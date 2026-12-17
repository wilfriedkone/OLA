import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AdminAuthController } from './admin/admin-auth.controller';
import { ConfigurationController } from './admin/configuration.controller';
import { DashboardController } from './admin/dashboard.controller';
import { OperationsController } from './admin/operations.controller';
import { TeamController } from './admin/team.controller';
import { AdminGuard, CustomerGuard, StaffGuard, TokenService } from './common/auth';
import { config } from './common/config';
import { AllExceptionsFilter } from './common/errors';
import { CustomerAuthController } from './customers/customer-auth.controller';
import { CustomerLoyaltyController } from './customers/customer-loyalty.controller';
import { CustomerMeController } from './customers/customer-me.controller';
import { CustomersService } from './customers/customers.service';
import { HealthController } from './health/health.controller';
import { LoyaltyService } from './loyalty/loyalty.service';
import { NotificationsService } from './notifications/notifications.service';
import { OtpService } from './otp/otp.service';
import { PrismaModule } from './prisma/prisma.module';
import { RedemptionsService } from './rewards/redemptions.service';
import { ConsoleSmsService, SmsService } from './sms/sms.service';
import { AdminShiftsController, StaffShiftsController } from './shifts/shifts.controller';
import { ShiftsService } from './shifts/shifts.service';
import { StaffController } from './staff/staff.controller';
import { TransactionsService } from './transactions/transactions.service';

@Module({
  imports: [PrismaModule, JwtModule.register({ secret: config.jwtSecret })],
  controllers: [HealthController, CustomerAuthController, CustomerMeController, CustomerLoyaltyController, StaffController,
    AdminAuthController, DashboardController, OperationsController, ConfigurationController, TeamController,
    StaffShiftsController, AdminShiftsController],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: SmsService, useClass: ConsoleSmsService },
    TokenService,
    CustomerGuard,
    StaffGuard,
    AdminGuard,
    OtpService,
    LoyaltyService,
    CustomersService,
    TransactionsService,
    NotificationsService,
    RedemptionsService,
    ShiftsService,
  ],
})
export class AppModule {}
