import { describe, expect, it } from 'vitest';
import { clearEventFieldErrors, eventFieldErrorId } from './form-errors';

describe('event form error lifecycle', () => {
  it('clears outdated nested agenda errors after editing or removing rows', () => {
    const errors = {
      agenda: 'Trùng giờ',
      'agenda.0.time': 'Ngoài thời gian',
      'agenda.1.title': 'Thiếu tên',
      title: 'Thiếu tên sự kiện',
    };
    expect(clearEventFieldErrors(errors, 'agenda')).toEqual({ title: errors.title });
    expect(errors['agenda.0.time']).toBe('Ngoài thời gian');
  });
  it('does not remove similarly prefixed or unrelated fields', () => {
    expect(clearEventFieldErrors({ title: 'A', titleExtra: 'B', date: 'C' }, 'title')).toEqual({
      titleExtra: 'B',
      date: 'C',
    });
  });
  it('generates a stable error description ID for nested fields', () => {
    expect(eventFieldErrorId('agenda.2.title')).toBe('event-error-agenda-2-title');
  });
});
