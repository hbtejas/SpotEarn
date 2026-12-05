export type SupabaseErrorKind = 'schema' | 'access' | 'network' | 'config' | 'generic';

export interface FriendlySupabaseError {
  kind: SupabaseErrorKind;
  titleKey: string;
  bodyKey: string;
}

function errorText(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error || '');
  const value = error as Record<string, unknown>;
  return [value.code, value.message, value.details, value.hint]
    .filter((part) => typeof part === 'string').join(' ');
}

export function classifySupabaseError(error: unknown, configError?: string | null): FriendlySupabaseError {
  const text = errorText(error);
  const code = typeof error === 'object' && error !== null ? String((error as { code?: unknown }).code || '') : '';

  if (configError || /Supabase URL|publishable key|configuration is incomplete/i.test(text)) {
    return { kind: 'config', titleKey: 'inventoryGenericTitle', bodyKey: 'inventoryConfigError' };
  }
  if (/PGRST20[0-4]|42P01|42883|PGRST202|requested function was not found|could not find.*schema cache|could not find a relationship|relation .* does not exist/i.test(text)) {
    return { kind: 'schema', titleKey: 'inventorySetupTitle', bodyKey: 'inventorySchemaBody' };
  }
  if (/PGRST30[0-9]|42501|permission denied|row-level security|invalid api key|jwt (expired|invalid)|unauthorized|forbidden/i.test(text) || ['401', '403'].includes(code)) {
    return { kind: 'access', titleKey: 'inventoryAccessTitle', bodyKey: 'inventoryAccessBody' };
  }
  if (error instanceof TypeError || /failed to fetch|fetch failed|network(error| request failed)?|load failed|timeout|timed out|ECONN(REFUSED|RESET)|ENOTFOUND|EAI_AGAIN/i.test(text)) {
    return { kind: 'network', titleKey: 'inventoryNetworkTitle', bodyKey: 'inventoryNetworkBody' };
  }
  return { kind: 'generic', titleKey: 'inventoryGenericTitle', bodyKey: 'inventoryGenericBody' };
}

export function logSupabaseError(operation: string, error: unknown) {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : null;
  if (import.meta.env.DEV) console.warn(`[${operation}]`, { code: typeof code === 'string' ? code : 'unknown' });
}
