import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { DomainError } from '@quickbasket/db';

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

export function jsonError(error: unknown, fallbackStatus = 500) {
  if (error instanceof DomainError) {
    return NextResponse.json(
      { success: false, error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        success: false,
        error: error.issues[0]?.message || 'Validation failed',
        issues: error.issues,
      },
      { status: 400 }
    );
  }
  const message = error instanceof Error ? error.message : 'Internal server error';
  return NextResponse.json({ success: false, error: message }, { status: fallbackStatus });
}
