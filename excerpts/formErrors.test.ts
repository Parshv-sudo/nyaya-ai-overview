import { describe, expect, it, vi } from 'vitest';
import { applyServerErrors } from './formErrors';

describe('applyServerErrors', () => {
  it('maps DRF field error arrays onto react-hook-form fields via fieldMap', () => {
    const setError = vi.fn();
    const err = {
      response: {
        data: {
          username: ['This username is already taken.'],
          organization_name: ['Name is too short.'],
        },
      },
    };

    const message = applyServerErrors(err, setError, {
      username: 'email',
      organization_name: 'organizationName',
    });

    expect(setError).toHaveBeenCalledWith('email', {
      type: 'server',
      message: 'This username is already taken.',
    });
    expect(setError).toHaveBeenCalledWith('organizationName', {
      type: 'server',
      message: 'Name is too short.',
    });
    expect(message).toBe('Please fix the highlighted field(s) below.');
  });

  it('returns general DRF detail/error messages without calling setError', () => {
    const setError = vi.fn();
    const err = {
      response: {
        data: {
          detail: 'No active account found with the given credentials.',
        },
      },
    };

    const message = applyServerErrors(err, setError);

    expect(setError).not.toHaveBeenCalled();
    expect(message).toBe('No active account found with the given credentials.');
  });

  it('returns fallback message when no response payload exists', () => {
    const setError = vi.fn();
    const message = applyServerErrors({}, setError, {}, 'Network unavailable.');

    expect(setError).not.toHaveBeenCalled();
    expect(message).toBe('Network unavailable.');
  });
});
