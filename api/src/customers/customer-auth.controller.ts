import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { CustomerAuth, CustomerRefresh, RegistrationClaim, TokenService } from '../common/auth';
import { AppError, notFound } from '../common/errors';
import { ciPhone, pin, vehicleType, ZodPipe } from '../common/validation';
import { OtpService } from '../otp/otp.service';
import { PrismaService } from '../prisma/prisma.service';
import { CustomersService } from './customers.service';

const otpRequest = z.object({ phone: ciPhone, purpose: z.enum(['REGISTER', 'LOGIN']).default('LOGIN') });
const otpVerify = z.object({ phone: ciPhone, code: z.string().regex(/^\d{6}$/, 'Le code contient 6 chiffres') });
const register = z.object({
  registrationToken: z.string().min(1),
  firstName: z.string().trim().min(1).max(50),
  lastName: z.string().trim().max(50).optional(),
  pin,
  vehicleType: vehicleType.optional(),
  termsAccepted: z.literal(true, { errorMap: () => ({ message: 'Les conditions doivent être acceptées' }) }),
  marketingConsent: z.boolean().default(false),
});
const refresh = z.object({ refreshToken: z.string().min(1) });

/**
 * Inscription et connexion depuis l'app client.
 * L'app indique son enseigne dans l'en-tête `X-Ola-Org` (ex. « ola-latrie »).
 */
@Controller('customer/auth')
export class CustomerAuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly customers: CustomersService,
  ) {}

  @Post('otp/request')
  @HttpCode(202)
  async requestOtp(@Headers('x-ola-org') org: string | undefined, @Body(new ZodPipe(otpRequest)) body: z.infer<typeof otpRequest>) {
    await this.organizationId(org);
    return this.otp.request(body.phone, body.purpose);
  }

  /** Code correct : session si le numéro est inscrit, sinon jeton d'inscription. */
  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(@Headers('x-ola-org') org: string | undefined, @Body(new ZodPipe(otpVerify)) body: z.infer<typeof otpVerify>) {
    const organizationId = await this.organizationId(org);
    await this.otp.verify(body.phone, ['REGISTER', 'LOGIN'], body.code);

    const customer = await this.prisma.customer.findUnique({
      where: { organizationId_phone: { organizationId, phone: body.phone } },
      include: { vehicles: true },
    });
    if (customer && customer.status === 'ACTIVE') {
      // Un client inscrit à la pompe qui ouvre l'app : numéro désormais vérifié, notifications push.
      const updated = await this.prisma.customer.update({
        where: { id: customer.id },
        data: { phoneVerified: true, hasSmartphone: true, preferredChannel: 'PUSH' },
        include: { vehicles: true },
      });
      return this.session(updated);
    }
    if (customer) throw new AppError('CUSTOMER_INACTIVE', 'Ce compte est bloqué. Contactez la station.');
    return { registrationToken: this.tokens.sign({ typ: 'registration', phone: body.phone, org: organizationId }) };
  }

  @Post('register')
  async register(@Body(new ZodPipe(register)) body: z.infer<typeof register>) {
    const claim = this.tokens.verify<RegistrationClaim>(body.registrationToken, 'registration');
    const customer = await this.customers.create({
      organizationId: claim.org,
      phone: claim.phone,
      firstName: body.firstName,
      lastName: body.lastName,
      pin: body.pin,
      vehicleType: body.vehicleType,
      marketingConsent: body.marketingConsent,
      phoneVerified: true,
      signupChannel: 'CUSTOMER_APP',
    });
    return this.session(customer);
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body(new ZodPipe(refresh)) body: z.infer<typeof refresh>) {
    const claim = this.tokens.verify<CustomerRefresh>(body.refreshToken, 'customer_refresh');
    const customer = await this.prisma.customer.findFirst({
      where: { id: claim.sub, organizationId: claim.org, status: 'ACTIVE' },
      include: { vehicles: true },
    });
    if (!customer) throw new AppError('CUSTOMER_INACTIVE', 'Ce compte n’est plus actif.', 401);
    return this.session(customer);
  }

  private async session(customer: Parameters<CustomersService['profile']>[0]) {
    const claim: CustomerAuth = { typ: 'customer', sub: customer.id, org: customer.organizationId };
    return {
      accessToken: this.tokens.sign(claim),
      refreshToken: this.tokens.sign({ ...claim, typ: 'customer_refresh' }),
      customer: await this.customers.profile(customer),
    };
  }

  private async organizationId(slug: string | undefined): Promise<string> {
    if (!slug) throw new AppError('VALIDATION_FAILED', 'En-tête X-Ola-Org manquant.');
    const org = await this.prisma.organization.findFirst({ where: { slug, active: true }, select: { id: true } });
    if (!org) throw notFound('NOT_FOUND', 'Enseigne inconnue.');
    return org.id;
  }
}
