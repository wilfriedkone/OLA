import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { audit, paged, pageQuery, period, periodQuery, stationScope } from '../admin/admin-common';
import { AdminAuth, AdminGuard, Auth, StaffAuth, StaffGuard } from '../common/auth';
import { AppError, notFound } from '../common/errors';
import { uuid, ZodPipe } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';
import { SHIFT_INCLUDE, ShiftsService } from './shifts.service';

/** Dossier des photos de compteurs (à sauvegarder avec la base). */
const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR ?? 'uploads');
const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const PHOTO_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

const reading = z.object({
  nozzleId: uuid,
  valueLiters: z.number().min(0, 'Index invalide').max(999_999_999, 'Index invalide'),
  photoUrl: z.string().regex(/^uploads\/[0-9a-f-]{36}\.(jpg|png|webp)$/).optional(),
});
const readingsBody = z.object({ readings: z.array(reading).min(1, 'Relevez au moins un index.').max(40) });

interface UploadedPhoto {
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Controller('staff')
@UseGuards(StaffGuard)
export class StaffShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  @Get('shifts/current')
  async current(@Auth() auth: StaffAuth) {
    return { shift: await this.shifts.current(auth) };
  }

  @Post('shifts')
  async open(@Auth() auth: StaffAuth, @Body(new ZodPipe(readingsBody)) body: z.infer<typeof readingsBody>) {
    return this.shifts.open(auth, body.readings);
  }

  @Post('shifts/:id/close')
  async close(@Auth() auth: StaffAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(readingsBody)) body: z.infer<typeof readingsBody>) {
    return this.shifts.close(auth, id, body.readings);
  }

  /** Photo d'un compteur (JPEG, PNG ou WebP, 5 Mo maximum). */
  @Post('uploads')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  upload(@UploadedFile() file: UploadedPhoto | undefined) {
    if (!file) throw new AppError('VALIDATION_FAILED', 'Aucune photo reçue.');
    const ext = PHOTO_TYPES[file.mimetype];
    if (!ext) throw new AppError('VALIDATION_FAILED', 'Format de photo non accepté (JPEG, PNG ou WebP).');
    mkdirSync(UPLOAD_DIR, { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    writeFileSync(join(UPLOAD_DIR, name), file.buffer);
    return { url: `uploads/${name}` };
  }
}

const shiftsQuery = z.object({
  ...periodQuery,
  ...pageQuery,
  stationId: uuid.optional(),
  status: z.enum(['OPEN', 'CLOSED', 'REVIEWED']).optional(),
  attendantId: uuid.optional(),
});

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminShiftsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shifts: ShiftsService,
  ) {}

  /** Services et rapprochements (litres pompés / litres fidélité). */
  @Get('shifts')
  async list(@Auth() auth: AdminAuth, @Query(new ZodPipe(shiftsQuery)) q: z.infer<typeof shiftsQuery>) {
    const stationId = stationScope(auth, q.stationId);
    const { from, to } = period(q);
    const where: Prisma.ShiftWhereInput = {
      station: { organizationId: auth.org },
      startedAt: { gte: from, lt: to },
      ...(stationId ? { stationId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.attendantId ? { attendantId: q.attendantId } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.shift.count({ where }),
      this.prisma.shift.findMany({ where, orderBy: { startedAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit, include: SHIFT_INCLUDE }),
    ]);
    return paged(rows.map((s) => this.shifts.view(s)), total, q.page, q.limit);
  }

  /** Le gérant a relu le service (et vérifié l'éventuel écart). */
  @Post('shifts/:id/review')
  async review(@Auth() auth: AdminAuth, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.object({ note: z.string().trim().max(500).optional() }))) body: { note?: string }) {
    const s = await this.prisma.shift.findFirst({ where: { id, station: { organizationId: auth.org } } });
    if (!s) throw notFound('NOT_FOUND', 'Service introuvable.');
    stationScope(auth, s.stationId);
    if (s.status !== 'CLOSED') throw new AppError('CONFLICT', s.status === 'OPEN' ? 'Le service est encore ouvert.' : 'Ce service est déjà validé.', HttpStatus.CONFLICT);
    await this.prisma.shift.update({ where: { id }, data: { status: 'REVIEWED', reviewedById: auth.sub, managerNote: body.note || null } });
    await audit(this.prisma, auth, 'shift.review', 'Shift', id, { status: s.status }, { status: 'REVIEWED', note: body.note });
    return { id, status: 'REVIEWED' };
  }

  /** Photo d'un compteur, réservée au gérant. */
  @Get('uploads/:name')
  photo(@Param('name') name: string, @Res() res: Response) {
    if (!PHOTO_NAME.test(name)) throw notFound('NOT_FOUND', 'Photo introuvable.');
    const file = join(UPLOAD_DIR, name);
    if (!existsSync(file)) throw notFound('NOT_FOUND', 'Photo introuvable.');
    res.setHeader('Content-Type', name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    createReadStream(file).pipe(res);
  }
}
