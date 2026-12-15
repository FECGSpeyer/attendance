import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PostgrestClient } from '@supabase/postgrest-js';
import { Tenant } from './interfaces';
import {
  isMissingFunctionError, isRegisterIdFormat, NonColumnTenantField, normalizeRegisterId, REGISTER_LINK_HEADER,
  TENANT_COLUMN_LIST, TENANT_COLUMNS, tenantEmbed, withRegisterLink,
} from './register-link';

/** The column list of the native app (attendix `lib/data/models/tenant/tenant_columns.dart`). */
const NATIVE_TENANT_COLUMNS = [
  'id', 'created_at', 'shortName', 'longName', 'maintainTeachers', 'showHolidays', 'type',
  'withExcuses', 'practiceStart', 'practiceEnd', 'seasonStart', 'parents', 'betaProgram', 'showMembersList',
  'region', 'song_sharing_id', 'additional_fields', 'auto_approve_registrations', 'registration_fields',
  'critical_rules', 'timezone', 'song_additional_fields', 'files_enabled', 'files_shared', 'files_max_bytes',
  'show_all_attendances', 'show_all_attendances_info_text', 'absence_reasons', 'late_reasons', 'duty_view',
  'shift_excused_as_present', 'ai_assistant_enabled',
];

/** Native-only columns this app has no field for. */
const NATIVE_ONLY = ['ai_assistant_enabled'];

describe('TENANT_COLUMNS', () => {
  it('never reads the registration link or all columns', () => {
    expect(TENANT_COLUMN_LIST).not.toContain('register_id');
    expect(TENANT_COLUMNS).not.toMatch(/register_id|\*/);
  });

  it('has no duplicates and joins the list', () => {
    expect(new Set(TENANT_COLUMN_LIST).size).toBe(TENANT_COLUMN_LIST.length);
    expect(TENANT_COLUMNS.split(', ')).toEqual([...TENANT_COLUMN_LIST]);
  });

  it('covers every column field of Tenant', () => {
    // A new field in Tenant fails to compile here until it is listed.
    const fields: Record<Exclude<keyof Tenant, NonColumnTenantField>, true> = {
      id: true, created_at: true, shortName: true, longName: true, logo_url: true, branding_text: true,
      maintainTeachers: true, showHolidays: true, type: true, withExcuses: true, practiceStart: true,
      practiceEnd: true, seasonStart: true, parents: true, betaProgram: true, region: true,
      song_sharing_id: true, song_source_tenant_id: true, additional_fields: true,
      auto_approve_registrations: true, registration_fields: true, critical_rules: true, timezone: true,
      showMembersList: true, shift_excused_as_present: true, show_all_attendances: true,
      show_all_attendances_info_text: true, song_additional_fields: true, absence_reasons: true,
      late_reasons: true, plan_block_templates: true, files_enabled: true, files_shared: true,
      files_max_bytes: true, duty_view: true, default_language: true,
    };
    expect([...TENANT_COLUMN_LIST].sort()).toEqual(Object.keys(fields).sort());
  });

  it('contains the columns of the native app it uses', () => {
    const missing = NATIVE_TENANT_COLUMNS
      .filter(c => !NATIVE_ONLY.includes(c))
      .filter(c => !(TENANT_COLUMN_LIST as readonly string[]).includes(c));
    expect(missing).toEqual([]);
  });

  it('embeds a tenant with the fixed list', () => {
    expect(tenantEmbed('tenant:tenant_id')).toBe(`tenant:tenant_id(${TENANT_COLUMNS})`);
  });
});

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      out.push(...sourceFiles(path));
    } else if (name.endsWith('.ts') && !name.endsWith('.spec.ts')) {
      out.push(path);
    }
  }
  return out;
}

describe('tenants queries in the app', () => {
  const files = sourceFiles(join(__dirname, '..'))
    // Generated types and this helper's own comments.
    .filter(f => !f.endsWith(join('utilities', 'supabase.ts')) && !f.endsWith(join('utilities', 'register-link.ts')))
    .map(f => ({ file: f, source: readFileSync(f, 'utf8') }));

  it('read tenants only with a fixed column list', () => {
    const offenders: string[] = [];
    for (const { file, source } of files) {
      // .from('tenants') … up to the end of the statement.
      for (const m of source.matchAll(/\.from\(['"`]tenants['"`]\)([\s\S]*?);/g)) {
        if (/\.select\(\s*(['"`]\*['"`])?\s*\)/.test(m[1])) {
          offenders.push(`${file}: ${m[0].replace(/\s+/g, ' ').slice(0, 120)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('never embed tenants with all columns', () => {
    const offenders: string[] = [];
    for (const { file, source } of files) {
      for (const m of source.matchAll(/(?:tenantId|tenant_id|tenants)\s*\(\s*\*\s*\)/g)) {
        offenders.push(`${file}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('read register_id only in TenantService', () => {
    const offenders = files
      .filter(({ source }) => /\.(select|eq|filter|match|is)\(\s*['"`][^'"`]*register_id/.test(source))
      .map(({ file }) => file)
      .filter(f => !f.endsWith(join('tenant', 'tenant.service.ts')));
    expect(offenders).toEqual([]);
  });
});

describe('withRegisterLink', () => {
  const client = new PostgrestClient('http://localhost/rest/v1');
  const headerOf = (q: unknown) => new Headers((q as { headers: HeadersInit }).headers).get(REGISTER_LINK_HEADER);

  it('sends the trimmed link as x-register-id', () => {
    const q = withRegisterLink(client.from('tenantUsers').insert({ userId: 'u' }), '  abc  ');
    expect(REGISTER_LINK_HEADER).toBe('x-register-id');
    expect(headerOf(q)).toBe('abc');
  });

  it('keeps the header through select and single', () => {
    const q = withRegisterLink(client.from('player').insert({ id: 1 }).select(), 'abc').single();
    expect(headerOf(q)).toBe('abc');
  });

  it('leaves the request unchanged without a link', () => {
    for (const link of [undefined, null, '', '   ']) {
      expect(headerOf(withRegisterLink(client.from('player').update({ img: 'x' }), link))).toBeNull();
    }
  });
});

describe('register link helpers', () => {
  it('accepts only the uuid format', () => {
    expect(isRegisterIdFormat('0b1f6a52-3c1d-4c0e-9a8e-2f7d5f0c1a2b')).toBe(true);
    expect(isRegisterIdFormat(' 0B1F6A52-3C1D-4C0E-9A8E-2F7D5F0C1A2B ')).toBe(true);
    expect(isRegisterIdFormat('register')).toBe(false);
    expect(isRegisterIdFormat('')).toBe(false);
    expect(isRegisterIdFormat(undefined)).toBe(false);
  });

  it('normalizes the link id', () => {
    expect(normalizeRegisterId(' abc ')).toBe('abc');
    expect(normalizeRegisterId('  ')).toBeNull();
    expect(normalizeRegisterId(null)).toBeNull();
    expect(normalizeRegisterId(42)).toBeNull();
  });

  it('recognizes a missing database function', () => {
    expect(isMissingFunctionError({ code: 'PGRST202' })).toBe(true);
    expect(isMissingFunctionError({ code: '42883' })).toBe(true);
    expect(isMissingFunctionError({ code: '42501' })).toBe(false);
    expect(isMissingFunctionError(null)).toBe(false);
  });
});
