import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { Role } from '../utilities/constants';
import { DbService } from './db.service';

@Injectable({
  providedIn: 'root'
})
export class AuthGuard {

  constructor(
    public db: DbService,
    private router: Router
  ) { }

  async canActivate(
    _: ActivatedRouteSnapshot,
    state: RouterStateSnapshot): Promise<boolean> {
    await this.db.checkToken();
    const role = this.db.tenantUser()?.role;

    if (!role) {
      this.router.navigateByUrl('/login');
      return false;
    }

    if (state.url === '/tabs/attendance' || state.url.startsWith('/tabs/attendance/') || state.url.startsWith('/tabs/attendance?')) {
      return role === Role.ADMIN || role === Role.HELPER || role === Role.VOICE_LEADER_HELPER || role === Role.VIEWER || role === Role.RESPONSIBLE;
    } else if (state.url === '/tabs/signout') {
      return role === Role.APPLICANT || role === Role.HELPER || role === Role.PLAYER || role === Role.NONE || role === Role.VOICE_LEADER || role === Role.VOICE_LEADER_HELPER;
    } else if (state.url === '/tabs/settings') {
      return Boolean(role);
    }

    // Dateiablage (u. a. über geteilte Direktlinks, siehe OpenFilePage).
    if (state.url === '/tabs/settings/files' || state.url.startsWith('/tabs/settings/files?')) {
      return this.db.canAccessFiles();
    }

    // Allgemeine Einstellungen (incl. registration link): admins and Verantwortliche only.
    if (state.url === '/tabs/settings/general' || state.url.startsWith('/tabs/settings/general?')) {
      return role === Role.ADMIN || role === Role.RESPONSIBLE;
    }

    if (state.url === '/tabs/parents') {
      return role === Role.PARENT;
    }

    return role === Role.ADMIN || role === Role.RESPONSIBLE || role === Role.VIEWER;
  }

}
