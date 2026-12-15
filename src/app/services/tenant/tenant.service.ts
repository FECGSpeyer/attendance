import { Injectable } from '@angular/core';
import { Role, SupabaseTable } from '../../utilities/constants';
import { Admin, Group, Organisation, Parent, Tenant, TenantUser, Viewer } from '../../utilities/interfaces';
import { Utils } from '../../utilities/Utils';
import { supabase } from '../base/supabase';
import { pickTenantUserFields } from '../../utilities/db-helpers';
import { translate } from '@jsverse/transloco';
import {
  isMissingFunctionError, isRegisterIdFormat, normalizeRegisterId, REGISTER_TENANT_COLUMNS, TENANT_COLUMNS, tenantEmbed,
} from '../../utilities/register-link';

@Injectable({
  providedIn: 'root'
})
export class TenantService {

  constructor() {}

  async getTenants(tenantUserIds: number[]): Promise<Tenant[]> {
    const { data, error } = await supabase
      .from('tenants')
      .select<string, Tenant>(TENANT_COLUMNS)
      .in('id', tenantUserIds)
      .order('longName', { ascending: true });

    if (error) {
      throw new Error(translate('db.loadTenantsFailed'));
    }

    return data as unknown as Tenant[];
  }

  async getTenantById(id: number): Promise<Tenant> {
    const { data, error } = await supabase
      .from('tenants')
      .select<string, Tenant>(TENANT_COLUMNS)
      .eq('id', id)
      .single();

    if (error) {
      throw new Error(translate('svc.loadTenantFailed2'));
    }

    return data as unknown as Tenant;
  }

  async updateTenantData(tenant: Partial<Tenant>, tenantId: number): Promise<Tenant> {
    delete tenant.favorite;
    const { data, error } = await supabase
      .from('tenants')
      .update(tenant as any)
      .match({ id: tenantId })
      .select<string, Tenant>(TENANT_COLUMNS)
      .single();

    if (error) {
      Utils.showToast(translate('svc.updateSettingsFailed'), 'danger');
      throw new Error(translate('svc.updateTenantDataFailed'));
    }

    return data as unknown as Tenant;
  }

  async getTenantsByUserId(userId: string): Promise<TenantUser[]> {
    const { data, error } = await supabase
      .from('tenantUsers')
      .select('*')
      .eq('userId', userId);

    if (error) {
      throw new Error(translate('db.loadTenantsFailed2'));
    }

    return data;
  }

  async getTenantUserById(tenantId: number, userId: string): Promise<TenantUser> {
    const { data, error } = await supabase
      .from('tenantUsers')
      .select('*')
      .match({ tenantId, userId })
      .single();

    if (error) {
      throw new Error(translate('svc.loadTenantFailed'));
    }

    return data;
  }

  async addUserToTenant(userId: string, role: Role, email: string, tenantId: number): Promise<void> {
    const { error } = await supabase
      .from('tenantUsers')
      .insert({ userId, role, tenantId, email });

    if (error) {
      throw new Error(translate('svc.addUserToTenantFailed'));
    }
  }

  async updateTenantUser(updates: Partial<TenantUser>, userId: string, tenantId: number): Promise<void> {
    const dbFields = pickTenantUserFields(updates);
    const { error } = await supabase
      .from('tenantUsers')
      .update(dbFields as any)
      .match({ userId, tenantId });

    if (error) {
      throw new Error(translate('svc.updateTenantUserFailed'));
    }
  }

  async removeUserFromTenant(appId: string, tenantId: number, deleteAdmin: boolean = false): Promise<void> {
    if (deleteAdmin) {
      const { error } = await supabase
        .from('tenantUsers')
        .delete()
        .eq('tenantId', tenantId)
        .eq('role', Role.ADMIN)
        .match({ userId: appId });

      if (error) {
        throw new Error(translate('db.removeFromTenantFailed'));
      }
      return;
    }

    const { data } = await supabase
      .from('tenantUsers')
      .select('*')
      .eq('role', Role.ADMIN)
      .eq('userId', appId)
      .eq('tenantId', tenantId)
      .single();

    if (data) {
      return; // Don't remove admin users
    }

    const { error } = await supabase
      .from('tenantUsers')
      .delete()
      .eq('tenantId', tenantId)
      .match({ userId: appId });

    if (error) {
      throw new Error(translate('db.removeFromTenantFailed'));
    }
  }

  async setFavorite(tenantId: number, userId: string, favorite: boolean): Promise<void> {
    await supabase
      .from('tenantUsers')
      .update({ favorite })
      .match({ tenantId, userId });
  }

  async getRoleFromTenantUser(appId: string, tenantId: number): Promise<Role> {
    const { data, error } = await supabase
      .from('tenantUsers')
      .select('role')
      .eq('userId', appId)
      .eq('tenantId', tenantId)
      .maybeSingle();

    if (error) {
      throw new Error(translate('db.loadRoleFailed'));
    }

    return (data?.role ?? Role.NONE) as Role;
  }

  // Viewers
  async getViewers(tenantId: number): Promise<Viewer[]> {
    const { data, error } = await supabase
      .from(SupabaseTable.VIEWERS)
      .select('*')
      .eq('tenantId', tenantId);

    if (error) {
      Utils.showToast(translate('svc.loadViewersFailed'), 'danger');
      throw error;
    }

    return data;
  }

  async createViewer(viewer: Partial<Viewer>, tenantId: number, appId: string): Promise<void> {
    const { error } = await supabase
      .from(SupabaseTable.VIEWERS)
      .insert({ ...viewer, tenantId, appId });

    if (error) {
      throw new Error(translate('db.addViewerFailed'));
    }
  }

  async deleteViewer(viewer: Viewer): Promise<void> {
    const { error } = await supabase
      .from(SupabaseTable.VIEWERS)
      .delete()
      .match({ id: viewer.id });

    if (error) {
      Utils.showToast(translate('db.deleteViewerFailed'), 'danger');
      throw error;
    }
  }

  // Parents
  async getParents(tenantId: number): Promise<Parent[]> {
    const { data, error } = await supabase
      .from('parents')
      .select('*')
      .eq('tenantId', tenantId);

    if (error) {
      Utils.showToast(translate('svc.loadParentsFailed'), 'danger');
      throw error;
    }

    return data;
  }

  async createParent(parent: Partial<Parent>, tenantId: number, appId: string): Promise<Parent> {
    const { error, data } = await supabase
      .from('parents')
      .insert({ ...parent, tenantId, appId })
      .select()
      .single();

    if (error) {
      throw new Error(translate('db.addParentFailed'));
    }

    return data;
  }

  async deleteParent(parent: Parent): Promise<void> {
    const { error } = await supabase
      .from('parents')
      .delete()
      .match({ id: parent.id });

    if (error) {
      Utils.showToast(translate('db.deleteParentFailed'), 'danger');
      throw error;
    }
  }

  // Organisation
  async getOrganisationForTenant(tenantId: number): Promise<Organisation | null> {
    const { data, error } = await (supabase as any)
      .from('organisations')
      .select(`*, ${tenantEmbed('tenants:tenants')}`)
      .contains('tenantIds', [tenantId])
      .single();

    if (error) {
      return null;
    }

    return data as Organisation;
  }

  async createOrganisation(name: string, tenantId: number, userId: string): Promise<Organisation> {
    const { data, error } = await (supabase as any)
      .from('organisations')
      .insert({ name, tenantIds: [tenantId], owner: userId })
      .select()
      .single();

    if (error) {
      throw new Error(translate('svc.createOrgFailed'));
    }

    return data as Organisation;
  }

  async linkTenantToOrganisation(tenantId: number, organisationId: number): Promise<void> {
    const { data: org } = await (supabase as any)
      .from('organisations')
      .select('*')
      .eq('id', organisationId)
      .single();

    if (!org) {
      throw new Error(translate('svc.orgNotFound'));
    }

    const tenantIds = [...(org.tenantIds || []), tenantId];

    await (supabase as any)
      .from('organisations')
      .update({ tenantIds })
      .eq('id', organisationId);
  }

  async unlinkTenantFromOrganisation(tenantId: number, organisationId: number): Promise<void> {
    const { data: org } = await (supabase as any)
      .from('organisations')
      .select('*')
      .eq('id', organisationId)
      .single();

    if (!org) {
      throw new Error(translate('svc.orgNotFound'));
    }

    const tenantIds = (org.tenantIds || []).filter((id: number) => id !== tenantId);

    if (tenantIds.length === 0) {
      await (supabase as any).from('organisations').delete().eq('id', organisationId);
    } else {
      await (supabase as any).from('organisations').update({ tenantIds }).eq('id', organisationId);
    }
  }

  // Admin users
  async getAdminUsers(tenantId: number): Promise<Admin[]> {
    const { data } = await supabase
      .from('tenantUsers')
      .select('*')
      .eq('tenantId', tenantId)
      .eq('role', Role.ADMIN);

    return data as unknown as Admin[];
  }

  async createAdminUser(userId: string, email: string, tenantId: number): Promise<void> {
    await this.addUserToTenant(userId, Role.ADMIN, email, tenantId);
  }

  // Create new tenant
  async createTenant(tenant: Partial<Tenant>): Promise<Tenant> {
    const { data, error } = await supabase
      .from('tenants')
      .insert(tenant as any)
      .select<string, Tenant>(TENANT_COLUMNS)
      .single();

    if (error) {
      throw new Error(translate('svc.createTenantFailed'));
    }

    return data as unknown as Tenant;
  }

  async deleteTenant(tenantId: number): Promise<void> {
    const { error } = await supabase
      .from('tenants')
      .delete()
      .eq('id', tenantId);

    if (error) {
      throw new Error(translate('svc.deleteTenantFailed'));
    }
  }

  // Tenant lookup methods
  async getTenantBySongSharingId(songSharingId: string): Promise<Tenant | null> {
    const { data } = await supabase
      .from('tenants')
      .select<string, Tenant>(TENANT_COLUMNS)
      .eq('song_sharing_id', songSharingId)
      .single();

    return data as unknown as Tenant;
  }

  /**
   * The group of a registration link, with the columns the registration page
   * needs ({@link REGISTER_TENANT_COLUMNS}), and the link itself as
   * `register_id` (the visitor knows it; the sign-up sends it along).
   * Reads through `public.public_register_tenant`; without that function the
   * same columns directly. Null for a malformed or unknown link; throws when
   * the link cannot be checked (e.g. offline), so that is not taken for an
   * invalid link.
   */
  async getTenantByRegisterId(registerId: string): Promise<Tenant | null> {
    if (!isRegisterIdFormat(registerId)) {
      return null;
    }
    const id = registerId.trim();

    let row: unknown = null;
    const { data, error } = await supabase.rpc('public_register_tenant', { p_register_id: id });
    if (!error) {
      row = data;
    } else if (isMissingFunctionError(error)) {
      const { data: direct, error: directError } = await supabase
        .from('tenants')
        .select(REGISTER_TENANT_COLUMNS)
        .eq('register_id', id)
        .maybeSingle();
      if (directError) {
        throw directError;
      }
      row = direct;
    } else {
      throw error;
    }

    if (!row || typeof row !== 'object' || !(row as Tenant).id) {
      return null;
    }
    return { ...(row as Tenant), register_id: id };
  }

  /**
   * The registration link id of a group; null while registration is off and
   * for every role except admins and Verantwortliche. Reads through
   * `public.tenant_register_id`; without that function the column directly
   * (as before). Throws when the link cannot be read, so callers never take
   * a failed read for "registration off". `role`: the caller's role in that
   * group; for every other role nothing is read (also not the column).
   */
  async getRegisterId(tenantId: number, role: Role | undefined): Promise<string | null> {
    if (role !== Role.ADMIN && role !== Role.RESPONSIBLE) {
      return null;
    }
    const { data, error } = await supabase.rpc('tenant_register_id', { p_tenant_id: tenantId });
    if (!error) {
      return normalizeRegisterId(data);
    }
    if (!isMissingFunctionError(error)) {
      throw error;
    }

    const { data: row, error: rowError } = await supabase
      .from('tenants')
      .select('register_id')
      .eq('id', tenantId)
      .maybeSingle();
    if (rowError) {
      throw rowError;
    }
    return normalizeRegisterId((row as { register_id?: unknown } | null)?.register_id);
  }
}
