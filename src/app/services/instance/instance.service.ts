import { Injectable, inject } from '@angular/core';
import { TenantService } from '../tenant/tenant.service';
import { TENANT_COLUMNS } from '../../utilities/register-link';
import { supabase } from '../base/supabase';
import { Tenant } from '../../utilities/interfaces';
import { Role, SUPER_DEVELOPER_EMAIL } from '../../utilities/constants';
import { Utils } from '../../utilities/Utils';
import { translate } from '@jsverse/transloco';

@Injectable({
  providedIn: 'root'
})
export class InstanceService {
  private readonly tenantSvc = inject(TenantService);

  async deleteInstance(tenantId: number): Promise<void> {
    const { error } = await supabase
      .from('tenants')
      .delete()
      .match({ id: tenantId });

    if (error) {
      Utils.showToast(translate('db.deleteInstanceFailed'), 'danger');
      throw new Error(error.message);
    }

    Utils.showToast(translate('db.instanceDeleted'));
  }

  async createInstance(tenant: Tenant, userId: string, userEmail: string): Promise<Tenant> {
    const { data, error } = await supabase
      .from('tenants')
      .insert(tenant as any)
      .select<string, Tenant>(TENANT_COLUMNS)
      .single();

    if (error) {
      Utils.showToast(translate('db.createInstanceFailed'), 'danger');
      throw new Error(error.message);
    }

    const usersToAdd = [{
      userId: '665fe2b4-d53f-4f17-a66b-46c0949af99a',
      role: Role.ADMIN,
      tenantId: data.id,
      email: SUPER_DEVELOPER_EMAIL
    }];

    if (userEmail !== SUPER_DEVELOPER_EMAIL) {
      usersToAdd.push({
        userId,
        role: Role.ADMIN,
        tenantId: data.id,
        email: userEmail,
      });
    }

    const { error: userError } = await supabase
      .from('tenantUsers')
      .insert(usersToAdd);

    if (userError) {
      Utils.showToast(translate('db.createUserFailed'), 'danger');
      throw new Error(userError.message);
    }

    Utils.showToast(translate('db.instanceCreated'));

    return data as unknown as Tenant;
  }

  async getTenantBySongSharingId(sharingId: string): Promise<Tenant | null> {
    const { data, error } = await supabase
      .from('tenants')
      .select<string, Tenant>(TENANT_COLUMNS)
      .eq('song_sharing_id', sharingId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return null;
      }
      Utils.showToast(translate('svc.loadTenantFailed2'), 'danger');
      throw error;
    }

    return data as unknown as Tenant;
  }

  /** The group of a registration link (see `TenantService.getTenantByRegisterId`). */
  async getTenantByRegisterId(registerId: string): Promise<Tenant | null> {
    return this.tenantSvc.getTenantByRegisterId(registerId);
  }
}
