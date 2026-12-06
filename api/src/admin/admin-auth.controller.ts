import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AdminAuth, AdminGuard, Auth, TokenService } from '../common/auth';
import { AppError, unauthorized } from '../common/errors';
import { verifyPin } from '../common/secrets';
import { ciPhone, ZodPipe } from '../common/validation';
import { PrismaService } from '../prisma/prisma.service';

const login = z.object({ phone: ciPhone, password: z.string().min(1, 'Indiquez votre mot de passe.') });

/** Trop d'essais : 5 mots de passe faux bloquent le numéro 15 minutes (mémoire du serveur). */
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

@Controller('admin')
export class AdminAuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  @Post('auth/login')
  @HttpCode(200)
  async login(@Body(new ZodPipe(login)) body: z.infer<typeof login>) {
    const now = Date.now();
    const f = failures.get(body.phone);
    if (f && f.until > now) {
      throw new AppError('TOO_MANY_REQUESTS', 'Trop d’essais. Réessayez dans 15 minutes.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const staff = await this.prisma.staffUser.findFirst({
      where: { phone: body.phone, active: true, role: { in: ['MANAGER', 'ORG_ADMIN'] }, passwordHash: { not: null } },
      include: { station: { select: { id: true, name: true } }, organization: { select: { id: true, name: true } } },
    });
    // verifyPin vérifie un hachage argon2 : il sert aussi aux mots de passe.
    const ok = staff?.passwordHash ? await verifyPin(staff.passwordHash, body.password) : false;
    if (!ok || !staff || !staff.organizationId) {
      // Un ancien blocage terminé remet le compteur à zéro ; sinon on cumule les erreurs.
      const expired = f !== undefined && f.until > 0 && f.until <= now;
      const count = (expired ? 0 : (f?.count ?? 0)) + 1;
      failures.set(body.phone, { count, until: count >= MAX_FAILURES ? now + LOCK_MS : 0 });
      throw unauthorized('Numéro ou mot de passe incorrect.');
    }
    failures.delete(body.phone);

    const claim: AdminAuth = { typ: 'admin', sub: staff.id, org: staff.organizationId, station: staff.stationId, role: staff.role };
    return { accessToken: this.tokens.sign(claim), user: this.view(staff) };
  }

  @Get('me')
  @UseGuards(AdminGuard)
  async me(@Auth() auth: AdminAuth) {
    const staff = await this.prisma.staffUser.findFirst({
      where: { id: auth.sub, active: true },
      include: { station: { select: { id: true, name: true } }, organization: { select: { id: true, name: true } } },
    });
    if (!staff) throw unauthorized();
    const stations = await this.prisma.station.findMany({
      where: { organizationId: auth.org, active: true, ...(auth.role === 'MANAGER' ? { id: auth.station ?? undefined } : {}) },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return { user: this.view(staff), stations };
  }

  private view(s: { id: string; firstName: string; lastName: string; role: string; station: { id: string; name: string } | null; organization: { id: string; name: string } | null }) {
    return { id: s.id, firstName: s.firstName, lastName: s.lastName, role: s.role, station: s.station, organization: s.organization };
  }
}
