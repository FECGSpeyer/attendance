import { Injectable, inject } from '@angular/core';
import { Group, GroupCategory, GroupMemberRef, Teacher } from '../../utilities/interfaces';
import { Utils } from '../../utilities/Utils';
import { supabase } from '../base/supabase';
import { pickGroupFields, pickTeacherFields } from '../../utilities/db-helpers';
import { TrackingEvent, TrackingService } from '../tracking/tracking.service';
import { translate } from '@jsverse/transloco';
import { isMissingFunctionError } from '../../utilities/register-link';

@Injectable({
  providedIn: 'root'
})
export class GroupService {

  private tracking = inject(TrackingService);

  constructor() {}

  async getGroups(tenantId: number): Promise<Group[]> {
    const { data } = await supabase
      .from('instruments')
      .select('*, categoryData:category(*)')
      .eq('tenantId', tenantId)
      .order('category')
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('name', { ascending: true });

    return data as any;
  }

  /**
   * The groups a visitor can choose on the registration form of a link (no
   * main groups, order as in {@link getGroups}), only `id` and `name`.
   * Reads through `public.public_register_groups`, which resolves the group
   * from the link; without that function the same columns directly. Empty
   * (with a warning) when they cannot be read, never throws.
   */
  async getRegisterGroups(registerId: string | null | undefined, tenantId: number): Promise<Group[]> {
    try {
      let rows: unknown = null;
      const id = typeof registerId === 'string' ? registerId.trim() : '';
      const { data, error } = id
        ? await supabase.rpc('public_register_groups', { p_register_id: id })
        : { data: null, error: { code: 'PGRST202' } };
      if (!error) {
        rows = data;
      } else if (isMissingFunctionError(error)) {
        const { data: direct, error: directError } = await supabase
          .from('instruments')
          .select('id, name, maingroup')
          .eq('tenantId', tenantId)
          .order('category')
          .order('sort_order', { ascending: true, nullsFirst: false })
          .order('name', { ascending: true });
        if (directError) {
          throw directError;
        }
        rows = direct;
      } else {
        throw error;
      }
      if (!Array.isArray(rows)) {
        return [];
      }
      return rows
        .filter((g: any) => g && g.maingroup !== true && typeof g.id === 'number' && typeof g.name === 'string')
        .map((g: any) => ({ id: g.id, name: g.name }) as Group);
    } catch (error) {
      console.warn('Could not load the groups of the registration link:', error);
      return [];
    }
  }

  getMainGroup(groups: Group[]): Group | undefined {
    return groups.find((inst: Group) => inst.maingroup);
  }

  async addGroup(name: string, tenantId: number, maingroup: boolean = false, category?: number | null): Promise<Group[]> {
    const { data } = await supabase
      .from('instruments')
      .insert({
        name,
        tuning: 'C',
        clefs: ['g'],
        tenantId,
        maingroup,
        ...(category != null ? { category } : {}),
      })
      .select();

    this.tracking.track(TrackingEvent.InstrumentAdded, { maingroup });
    return data;
  }

  async updateGroup(updates: Partial<Group>, id: number): Promise<Group[]> {
    const dbFields = pickGroupFields(updates);
    const { data, error } = await supabase
      .from('instruments')
      .update(dbFields as any)
      .match({ id })
      .select();

    if (error) {
      if (error.code === '23505') {
        Utils.showToast(translate('svc.onlyOneMainGroup'), 'danger');
      } else {
        Utils.showToast(translate('svc.updateGroupFailed'), 'danger');
      }
      throw new Error(translate('svc.updateGroupFailed'));
    }

    this.tracking.track(TrackingEvent.InstrumentUpdated);
    return data;
  }

  async removeGroup(id: number, tenantId: number): Promise<Group[]> {
    const { data, error } = await supabase
      .from('instruments')
      .delete()
      .match({ id, tenantId })
      .select();

    if (error) {
      throw error;
    }

    this.tracking.track(TrackingEvent.InstrumentRemoved);
    return data;
  }

  /**
   * Everyone whose row still points at the group: active, archived (left)
   * and open registrations (pending). Each of them keeps the group from
   * being deleted.
   */
  async getPeopleInGroup(groupId: number, tenantId: number): Promise<GroupMemberRef[]> {
    const { data, error } = await supabase
      .from('player')
      .select('id, firstName, lastName, left, pending')
      .eq('tenantId', tenantId)
      .eq('instrument', groupId)
      .order('lastName')
      .order('firstName');

    if (error) {
      throw error;
    }

    return (data ?? []).map((row: any) => ({
      id: row.id,
      name: `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim(),
      archived: Boolean(row.left),
      pending: Boolean(row.pending),
    }));
  }

  /** Moves the people still in fromGroupId to toGroupId (same tenant). */
  async movePeopleToGroup(personIds: number[], fromGroupId: number, toGroupId: number, tenantId: number): Promise<void> {
    if (!personIds.length || fromGroupId === toGroupId) {
      return;
    }
    const { error } = await supabase
      .from('player')
      .update({ instrument: toGroupId })
      .in('id', personIds)
      .eq('instrument', fromGroupId)
      .eq('tenantId', tenantId);

    if (error) {
      throw error;
    }
  }

  // Group Categories
  async getGroupCategories(tenantId: number): Promise<GroupCategory[]> {
    const { data } = await supabase
      .from('group_categories')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('index', { ascending: true });

    return data;
  }

  async addGroupCategory(category: Partial<GroupCategory>, tenantId: number): Promise<void> {
    const { error } = await supabase
      .from('group_categories')
      .insert({ ...category, tenant_id: tenantId } as GroupCategory)
      .select();

    if (error) {
      throw new Error(translate('svc.addGroupCategoryFailed'));
    }
  }

  async updateGroupCategory(category: Partial<GroupCategory>, id: string): Promise<GroupCategory[]> {
    const { data } = await supabase
      .from('group_categories')
      .update(category)
      .match({ id });

    return data;
  }

  async removeGroupCategory(id: string): Promise<void> {
    await supabase
      .from('group_categories')
      .delete()
      .match({ id });
  }

  // Teachers
  async getTeachers(tenantId: number): Promise<Teacher[]> {
    const { data } = await supabase
      .from('teachers')
      .select('*')
      .eq('tenantId', tenantId)
      .order('name', { ascending: true });

    return data;
  }

  async addTeacher(teacher: Teacher, tenantId: number): Promise<Teacher[]> {
    const dbFields = pickTeacherFields({ ...teacher, tenantId });
    const { data } = await supabase
      .from('teachers')
      .insert(dbFields as any)
      .select();

    this.tracking.track(TrackingEvent.TeacherAdded);
    return data;
  }

  async updateTeacher(teacher: Partial<Teacher>, id: number): Promise<Teacher[]> {
    const dbFields = pickTeacherFields(teacher);
    const { data } = await supabase
      .from('teachers')
      .update(dbFields as any)
      .match({ id });

    this.tracking.track(TrackingEvent.TeacherUpdated);
    return data;
  }
}
