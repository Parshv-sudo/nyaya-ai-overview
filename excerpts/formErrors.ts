import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

/**
 * Maps Django REST Framework (DRF) validation error payloads onto
 * react-hook-form fields via `setError`, returning a form-level fallback message.
 */
export function applyServerErrors<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  fieldMap: Record<string, Path<T>> = {},
  fallbackMessage = 'Something went wrong. Please review the form and try again.'
): string {
  const responseData = (err as any)?.response?.data;

  if (!responseData) {
    return (err as any)?.message || fallbackMessage;
  }

  if (typeof responseData === 'string') {
    return responseData;
  }

  if (typeof responseData === 'object') {
    let mappedAnyField = false;
    const generalMessages: string[] = [];

    for (const [rawKey, rawValue] of Object.entries(responseData)) {
      const message = Array.isArray(rawValue)
        ? rawValue.filter(Boolean).map(String).join(' ')
        : typeof rawValue === 'string'
        ? rawValue
        : '';

      if (!message) continue;

      if (rawKey === 'detail' || rawKey === 'error' || rawKey === 'non_field_errors') {
        generalMessages.push(message);
        continue;
      }

      const targetField = fieldMap[rawKey] || (rawKey as Path<T>);
      try {
        setError(targetField, { type: 'server', message });
        mappedAnyField = true;
      } catch {
        generalMessages.push(`${rawKey}: ${message}`);
      }
    }

    if (generalMessages.length > 0) {
      return generalMessages.join(' ');
    }
    if (mappedAnyField) {
      return 'Please fix the highlighted field(s) below.';
    }
  }

  return fallbackMessage;
}
