import { ulid } from 'ulid';
import type { IdGen } from '../core/ports.js';

export class UlidIdGen implements IdGen {
  ulid(): string {
    return ulid();
  }
}
