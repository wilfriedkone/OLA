import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { config } from './config';
import { unauthorized } from './errors';

export type StaffRole = 'SUPER_ADMIN' | 'ORG_ADMIN' | 'MANAGER' | 'ATTENDANT' | 'CASHIER';

export interface CustomerAuth {
  typ: 'customer';
  sub: string; // customerId
  org: string; // organizationId
}

export interface CustomerRefresh {
  typ: 'customer_refresh';
  sub: string;
  org: string;
}

export interface RegistrationClaim {
  typ: 'registration';
  phone: string;
  org: string;
}

export interface StaffAuth {
  typ: 'staff';
  sub: string; // staffId
  org: string;
  station: string;
  device: string;
  role: StaffRole;
}

/** Gérant ou administrateur connecté au back-office. */
export interface AdminAuth {
  typ: 'admin';
  sub: string; // staffId
  org: string;
  station: string | null; // null pour un administrateur d'enseigne
  role: StaffRole;
}

type Claim = CustomerAuth | CustomerRefresh | RegistrationClaim | StaffAuth | AdminAuth;

@Injectable()
export class TokenService {
  constructor(private readonly jwt: JwtService) {}

  sign(claim: Claim): string {
    const ttl =
      claim.typ === 'customer'
        ? config.customerAccessTtl
        : claim.typ === 'customer_refresh'
          ? config.customerRefreshTtl
          : claim.typ === 'registration'
            ? config.registrationTtl
            : claim.typ === 'admin'
              ? config.adminAccessTtl
              : config.staffAccessTtl;
    return this.jwt.sign({ ...claim }, { secret: config.jwtSecret, expiresIn: ttl });
  }

  /** Vérifie un jeton et son type. Lève 401 sinon. */
  verify<T extends Claim>(token: string, typ: T['typ']): T {
    try {
      const payload = this.jwt.verify<T & { iat: number; exp: number }>(token, { secret: config.jwtSecret });
      if (payload.typ !== typ) throw new Error('type');
      return payload;
    } catch {
      throw unauthorized();
    }
  }
}

function bearer(req: Request): string {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  return token;
}

@Injectable()
export class CustomerGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { auth?: unknown }>();
    req.auth = this.tokens.verify<CustomerAuth>(bearer(req), 'customer');
    return true;
  }
}

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { auth?: unknown }>();
    req.auth = this.tokens.verify<StaffAuth>(bearer(req), 'staff');
    return true;
  }
}

/** Récupère l'identité vérifiée par le garde (client ou personnel). */
export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<{ auth: unknown }>().auth;
});

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { auth?: unknown }>();
    req.auth = this.tokens.verify<AdminAuth>(bearer(req), 'admin');
    return true;
  }
}
