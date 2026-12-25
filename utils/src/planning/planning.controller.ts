import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import {
  approveProposalSchema,
  calendarQuerySchema,
  correctProgressSchema,
  createBasePlanSchema,
  logProgressSchema,
  updateCapacitySchema,
} from './planning.schemas';
import { PlanningService } from './planning.service';

function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues
      .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
      .join('; ');
    throw new BadRequestException(message);
  }
  return result.data;
}

@Controller()
export class PlanningController {
  constructor(private readonly planningService: PlanningService) {}

  @Post('plans/base')
  createBasePlan(@Body() body: unknown) {
    const input = parseOrThrow(createBasePlanSchema, body);
    return this.planningService.createBasePlan(input);
  }

  @Get('plans/base')
  getBasePlan() {
    return this.planningService.getBasePlan();
  }

  @Get('plans/current')
  getCurrentPlan() {
    return this.planningService.getCurrentPlan();
  }

  @Get('plans/compare')
  compareCurrentWithBase() {
    return this.planningService.compareCurrentWithBase();
  }

  @Post('progress')
  @HttpCode(HttpStatus.OK)
  logProgress(@Body() body: unknown) {
    const input = parseOrThrow(logProgressSchema, body);
    return this.planningService.logProgress(input);
  }

  @Post('progress/:id/correct')
  @HttpCode(HttpStatus.OK)
  correctProgress(
    @Param('id', new ParseUUIDPipe()) progressEntryId: string,
    @Body() body: unknown,
  ) {
    const input = parseOrThrow(correctProgressSchema, body);
    return this.planningService.correctProgress(progressEntryId, input);
  }

  @Patch('plans/current/capacity')
  updateCurrentCapacity(@Body() body: unknown) {
    const input = parseOrThrow(updateCapacitySchema, body);
    return this.planningService.updateCurrentCapacity(input);
  }

  @Post('plans/preview')
  @HttpCode(HttpStatus.OK)
  previewCascade() {
    return this.planningService.previewCascade();
  }

  @Post('plans/proposals/:id/approve')
  @HttpCode(HttpStatus.OK)
  approveProposal(
    @Param('id', new ParseUUIDPipe()) proposalId: string,
    @Body() body: unknown,
  ) {
    const input = parseOrThrow(approveProposalSchema, body);
    return this.planningService.approveProposal(proposalId, input);
  }

  @Get('calendar')
  getCalendar(@Query() query: unknown) {
    const input = parseOrThrow(calendarQuerySchema, query);
    return this.planningService.getCalendar(input);
  }

  @Get('goals/overview')
  getGoalsOverview() {
    return this.planningService.getGoalsOverview();
  }

  @Post('plans/repair-placement-calendar')
  @HttpCode(HttpStatus.OK)
  repairPlacementCalendar() {
    return this.planningService.repairPlacementCalendar();
  }

  @Get('plans/track')
  getActiveTrack() {
    return this.planningService.getActiveTrack();
  }

  @Get('plans/templates')
  getPlanTemplates() {
    return this.planningService.getPlanTemplates();
  }

  @Get('plans/export')
  exportCurrentPlan() {
    return this.planningService.exportCurrentPlanBundle();
  }

  @Post('plans/import/verify')
  @HttpCode(HttpStatus.OK)
  verifyPlanImport(@Body() body: unknown) {
    return this.planningService.verifyPlanImport(body);
  }

  @Post('plans/import/apply')
  @HttpCode(HttpStatus.CREATED)
  applyPlanImport(
    @Body() body: unknown,
    @Query('mode') mode?: 'create' | 'replace',
  ) {
    const resolvedMode = mode === 'replace' ? 'replace' : 'create';
    return this.planningService.applyPlanImport(body, resolvedMode);
  }
}
