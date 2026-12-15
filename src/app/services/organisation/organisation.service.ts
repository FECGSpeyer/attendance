import { Injectable } from '@angular/core';
import { tenantEmbed } from '../../utilities/register-link';
import { supabase } from '../base/supabase';
import { ExtraField, FieldSelection, Organisation, OrganisationPersonFieldValue, Plan, Tenant, Player, Attendance } from '../../utilities/interfaces';
import { Utils } from '../../utilities/Utils';
import { translate } from '@jsverse/transloco';

@Injectable({
  providedIn: 'root'
})
export class OrganisationService {

  async updateOrgExtraFields(orgId: number, fields: ExtraField[]): Promise<Organisation> {
    const { data, error } = await supabase
      .from('tenant_groups')
      .update({ additional_fields: fields as any })
      .eq('id', orgId)
      .select()
      .single();

    if (error) {
      Utils.showToast(translate('svc.saveOrgFieldsFailed'), 'danger');
      throw error;
    }

    return data as unknown as Organisation;
  }

  async getPersonFieldValues(orgId: number, personKey: string): Promise<Record<string, any>> {
    const { data, error } = await supabase
      .from('tenant_group_person_fields' as any)
      .select('field_id, value')
      .eq('tenant_group', orgId)
      .eq('person_key', personKey);

    if (error) {
      Utils.showToast(translate('svc.loadSharedFieldsFailed'), 'danger');
      throw error;
    }

    return Object.fromEntries((data as unknown as Pick<OrganisationPersonFieldValue, 'field_id' | 'value'>[])
      .map(entry => [entry.field_id, entry.value]));
  }

  async getPersonFieldValuesForPeople(
    orgId: number,
    personKeys: string[],
  ): Promise<Map<string, Record<string, any>>> {
    if (!personKeys.length) { return new Map(); }

    const { data, error } = await supabase
      .from('tenant_group_person_fields' as any)
      .select('person_key, field_id, value')
      .eq('tenant_group', orgId)
      .in('person_key', personKeys);

    if (error) {
      Utils.showToast(translate('svc.loadSharedFieldsFailed'), 'danger');
      throw error;
    }

    const values = new Map<string, Record<string, any>>();
    for (const entry of data as unknown as Array<Pick<OrganisationPersonFieldValue, 'person_key' | 'field_id' | 'value'>>) {
      const personValues = values.get(entry.person_key) ?? {};
      personValues[entry.field_id] = entry.value;
      values.set(entry.person_key, personValues);
    }
    return values;
  }

  async updatePersonFieldValues(
    orgId: number,
    personKey: string,
    values: Record<string, any>,
  ): Promise<void> {
    const rows = Object.entries(values).map(([field_id, value]) => ({
      tenant_group: orgId,
      person_key: personKey,
      field_id,
      value,
    }));

    if (!rows.length) { return; }

    const { error } = await supabase
      .from('tenant_group_person_fields' as any)
      .upsert(rows, { onConflict: 'tenant_group,person_key,field_id' });

    if (error) {
      Utils.showToast(translate('svc.saveSharedFieldsFailed'), 'danger');
      throw error;
    }
  }

  async deletePersonFieldValues(orgId: number, fieldIds: string[]): Promise<void> {
    if (!fieldIds.length) { return; }
    const { error } = await supabase
      .from('tenant_group_person_fields')
      .delete()
      .eq('tenant_group', orgId)
      .in('field_id', fieldIds);

    if (error) {
      Utils.showToast(translate('svc.deleteSharedFieldValuesFailed'), 'danger');
      throw error;
    }
  }

  async createOrganisation(name: string): Promise<Organisation> {
    const { data, error } = await supabase
      .from('tenant_groups')
      .insert({ name })
      .select()
      .single();

    if (error) {
      Utils.showToast(translate('svc.createOrgFailed'), 'danger');
      throw error;
    }

    return data as unknown as Organisation;
  }

  async linkTenantToOrganisation(tenantId: number, organisation: Organisation): Promise<void> {
    const { error } = await supabase
      .from('tenant_group_tenants')
      .insert({
        tenant_id: tenantId,
        tenant_group: organisation.id,
      });

    if (error) {
      Utils.showToast(translate('svc.linkOrgFailed'), 'danger');
      throw error;
    }
  }

  async unlinkTenantFromOrganisation(tenantId: number, orgId: number): Promise<void> {
    const { error } = await supabase
      .from('tenant_group_tenants')
      .delete()
      .eq('tenant_id', tenantId)
      .eq('tenant_group', orgId);

    if (error) {
      Utils.showToast(translate('svc.removeOrgFailed'), 'danger');
      throw error;
    }

    // check if there are still tenants in the organisation if not delete the organisation
    const { data, error: fetchError } = await supabase
      .from('tenant_group_tenants')
      .select('*')
      .eq('tenant_group', orgId);

    if (fetchError) {
      Utils.showToast(translate('svc.removeOrgFailed'), 'danger');
      throw fetchError;
    }

    if (data.length === 0) {
      await supabase
        .from('tenant_groups')
        .delete()
        .match({ id: orgId });
    }
  }

  async getOrganisationFromTenant(tenantId: number): Promise<Organisation | null> {
    const { data, error } = await supabase
      .from('tenant_group_tenants')
      .select('*, tenant_group_data:tenant_group(*)')
      .eq('tenant_id', tenantId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      Utils.showToast(translate('svc.loadOrgFailed'), 'danger');
      throw error;
    }

    return data.tenant_group_data as unknown as Organisation;
  }

  async getInstancesOfOrganisation(orgId: number): Promise<Tenant[]> {
    const { data, error } = await supabase
      .from('tenant_group_tenants')
      .select<string, any>(tenantEmbed('tenant:tenant_id'))
      .eq('tenant_group', orgId);

    if (error) {
      Utils.showToast(translate('svc.loadOrgsFailed'), 'danger');
      throw error;
    }

    return data.map(d => d.tenant as any);
  }

  async getAllPersonsFromOrganisation(tenants: Tenant[]): Promise<Player[]> {
    const { data, error } = await supabase
      .from('player')
      .select('*')
      .in('tenantId', tenants.map(t => t.id))
      .is('pending', false)
      .is('left', null)
      .order('lastName', { ascending: true })
      .order('firstName', { ascending: true });

    if (error) {
      Utils.showToast(translate('db.loadPeopleFailed'), 'danger');
      throw error;
    }

    return data as any;
  }

  async getOrganisationsFromUser(userId: string): Promise<Organisation[]> {
    const { data: tenants, error: fetchError } = await supabase
      .from('tenantUsers')
      .select<string, any>(`*, ${tenantEmbed('tenantId')}`)
      .eq('userId', userId)
      .or('role.eq.1, role.eq.5');

    if (fetchError) {
      Utils.showToast(translate('db.loadTenantsFailed2'), 'danger');
      throw fetchError;
    }

    const { data, error } = await supabase
      .from('tenant_group_tenants')
      .select('*, tenant_group_data:tenant_group(*)')
      .in('tenant_id', tenants.map((t: any) => t.tenantId.id));

    if (error) {
      Utils.showToast(translate('svc.loadOrgsFailed'), 'danger');
      throw error;
    }

    // make sure there are no duplicates
    const uniqueOrgs = Array.from(new Set(data.map(d => d.tenant_group_data.id)))
      .map(id => data.find(d => d.tenant_group_data.id === id).tenant_group_data);

    return uniqueOrgs as unknown as Organisation[];
  }

  async getTenantsFromOrganisation(tenantId: number): Promise<Tenant[]> {
    const organisation = await this.getOrganisationFromTenant(tenantId);
    if (!organisation) {
      return [];
    }

    const { data, error } = await supabase
      .from('tenant_group_tenants')
      .select<string, any>(`*, ${tenantEmbed('tenant:tenant_id')}`)
      .eq('tenant_group', organisation.id);

    if (error) {
      Utils.showToast(translate('db.loadTenantsFailed2'), 'danger');
      throw error;
    }

    return data.map(d => d.tenant).filter((t: any) => t.id !== tenantId) as unknown as Tenant[];
  }

  async getLinkedTenants(tenantId: number): Promise<Tenant[]> {
    const { data: tenantGroupTenants, error: tenantGroupTenantsError } = await supabase
      .from('tenant_group_tenants')
      .select<string, any>(`*, ${tenantEmbed('tenant:tenant_id')}`);

    if (tenantGroupTenantsError) {
      Utils.showToast(translate('db.loadGroupMembersFailed'), 'danger');
      throw tenantGroupTenantsError;
    }

    const groups = tenantGroupTenants.filter((tgt: any) => tgt.tenant_id === tenantId);
    return tenantGroupTenants.filter((tgt: any) =>
      groups.some((g: any) => g.tenant_group === tgt.tenant_group) && tgt.tenant_id !== tenantId
    ).map((tgt: any) => tgt.tenant) as unknown as Tenant[];
  }

  async getOrgPlans(orgId: number): Promise<(Attendance & { tenantName?: string })[]> {
    const { data: tgts, error: tgtError } = await supabase
      .from('tenant_group_tenants')
      .select('tenant_id, tenant:tenant_id(longName)')
      .eq('tenant_group', orgId);

    if (tgtError) {
      Utils.showToast(translate('svc.loadOrgPlansFailed'), 'danger');
      throw tgtError;
    }

    const tenantIds = tgts.map((t: any) => t.tenant_id);
    const tenantNameById: Record<number, string> = {};
    for (const t of tgts as any[]) {
      tenantNameById[t.tenant_id] = t.tenant?.longName ?? '';
    }

    if (!tenantIds.length) { return []; }

    const query = supabase.from('attendance').select('id, date, plan, typeInfo, type_id, tenantId, is_org_plan') as any;
    const { data, error } = await query
      .in('tenantId', tenantIds)
      .eq('is_org_plan', true)
      .eq('archived', false)
      .not('plan', 'is', null)
      .order('date', { ascending: true });

    if (error) {
      Utils.showToast(translate('svc.loadOrgPlansFailed'), 'danger');
      throw error;
    }

    return (data as any[]).map(row => ({
      ...row,
      tenantName: tenantNameById[row.tenantId] ?? '',
    }));
  }

  async generatePublicPlanKey(orgId: number): Promise<string> {
    const key = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const { error } = await supabase
      .from('tenant_groups')
      .update({ public_plan_key: key } as any)
      .eq('id', orgId);

    if (error) {
      Utils.showToast(translate('svc.createPublicLinkFailed'), 'danger');
      throw error;
    }

    return key;
  }

  async revokePublicPlanKey(orgId: number): Promise<void> {
    const { error } = await supabase
      .from('tenant_groups')
      .update({ public_plan_key: null } as any)
      .eq('id', orgId);

    if (error) {
      Utils.showToast(translate('svc.revokePublicLinkFailed'), 'danger');
      throw error;
    }
  }

  async updateOrgPlanningTemplates(orgId: number, templates: Plan[]): Promise<Organisation> {
    const { data, error } = await supabase
      .from('tenant_groups')
      .update({ planning_templates: templates } as any)
      .eq('id', orgId)
      .select()
      .single();

    if (error) {
      Utils.showToast(translate('svc.savePlanTemplatesFailed'), 'danger');
      throw error;
    }

    return data as unknown as Organisation;
  }

  async updateOrgDefaultFields(orgId: number, fields: FieldSelection[]): Promise<Organisation> {
    const { data, error } = await supabase
      .from('tenant_groups')
      .update({ default_fields: fields } as any)
      .eq('id', orgId)
      .select()
      .single();

    if (error) {
      Utils.showToast(translate('svc.saveDefaultFieldsFailed'), 'danger');
      throw error;
    }

    return data as unknown as Organisation;
  }

  async updateOrgName(orgId: number, name: string): Promise<Organisation> {
    const { data, error } = await supabase
      .from('tenant_groups')
      .update({ name })
      .eq('id', orgId)
      .select()
      .single();

    if (error) {
      Utils.showToast(translate('svc.renameOrgFailed'), 'danger');
      throw error;
    }

    return data as unknown as Organisation;
  }

  async updateOrgBranding(orgId: number, updates: { logo_url?: string | null; branding_text?: string | null }): Promise<Organisation> {
    const { data, error } = await supabase
      .from('tenant_groups')
      .update(updates as any)
      .eq('id', orgId)
      .select()
      .single();

    if (error) {
      Utils.showToast(translate('svc.saveBrandingFailed'), 'danger');
      throw error;
    }

    return data as unknown as Organisation;
  }

  /** Gemeinde App link settings (columns exist only after supabase/sql/add_gemeinde_app_link.sql). */
  async updateOrgGemeindeApp(orgId: number, updates: { beamer_files_enabled?: boolean; gemeinde_app_key_hash?: string | null; gemeinde_app_key_hint?: string | null }): Promise<Organisation> {
    const { data, error } = await supabase
      .from('tenant_groups')
      .update(updates as any)
      .eq('id', orgId)
      .select()
      .single();

    if (error) {
      Utils.showToast(translate('svc.saveGemeindeAppFailed'), 'danger');
      throw error;
    }

    return data as unknown as Organisation;
  }
}
