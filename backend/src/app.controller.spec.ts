import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { InfraService } from './infra.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: InfraService,
          useValue: {
            checkPostgres: jest.fn().mockResolvedValue('up'),
            checkRedis: jest.fn().mockResolvedValue('up'),
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('health', () => {
    it('should return ok when postgres and redis are up', async () => {
      await expect(appController.getHealth()).resolves.toEqual({
        status: 'ok',
        postgres: 'up',
        redis: 'up',
      });
    });
  });
});
