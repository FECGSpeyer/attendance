import { Component, Input, OnInit } from '@angular/core';
import { AlertController, ModalController } from '@ionic/angular/lazy';
import { AiService } from 'src/app/services/ai.service';
import { DbService } from 'src/app/services/db.service';
import { DefaultAttendanceType } from 'src/app/utilities/constants';
import { GroupCategory, Group, GroupMemberRef } from 'src/app/utilities/interfaces';
import { Utils } from 'src/app/utilities/Utils';
import { translate } from '@jsverse/transloco';

@Component({
    selector: 'app-instrument',
    templateUrl: './instrument.page.html',
    styleUrls: ['./instrument.page.scss'],
    standalone: false
})
export class InstrumentPage implements OnInit {
  @Input() existingInstrument: Group;
  public instrument: Group;
  public isChoir = false;
  public isGeneral = false;
  public categories: GroupCategory[] = [];

  constructor(
    private db: DbService,
    private ai: AiService,
    private modalController: ModalController,
    private alertController: AlertController
  ) { }

  async ngOnInit() {
    this.categories = await this.db.getGroupCategories();
    this.isChoir = this.db.tenant().type === DefaultAttendanceType.CHOIR;
    this.isGeneral = this.db.tenant().type === DefaultAttendanceType.GENERAL;
    this.instrument = { ...this.existingInstrument };
  }

  async generateSynonyms() {
    if (!this.instrument.name || this.instrument.name.trim().length === 0) {
      Utils.showToast(translate('instruments.nameFirst'), 'danger');
      return;
    }

    const loading = await Utils.getLoadingElement(10000, translate('instruments.generatingSynonyms'));
    await loading.present();

    try {
      const synonyms = await this.ai.getGroupSynonyms(this.instrument.name);
      this.instrument.synonyms = synonyms;
      await loading.dismiss();
      Utils.showToast(translate('instruments.synonymsGenerated'));
    } catch (error) {
      console.error('Fehler beim Generieren der Synonyme:', error);
      await loading.dismiss();
      Utils.showToast(translate('instruments.synonymsFailed'), 'danger');
    }
  }

  async update() {
    if (!this.instrument.name) {
      Utils.showToast(translate('instruments.nameRequired'), 'danger');
      return;
    }

    await this.db.updateGroup({
      notes: this.instrument.notes,
      range: this.instrument.range,
      tuning: this.instrument.tuning,
      clefs: this.instrument.clefs,
      name: this.instrument.name,
      maingroup: this.instrument.maingroup,
      category: this.instrument.category,
      synonyms: this.instrument.synonyms,
    }, this.instrument.id);

    Utils.showToast(translate('instruments.updated', { name: this.instrument.name }));
    await this.modalController.dismiss({
      updated: true,
    });
  }

  async delete() {
    let members: GroupMemberRef[];
    try {
      // Archived people and open registrations block deletion too.
      members = await this.db.getPeopleInGroup(this.instrument.id);
    } catch {
      Utils.showToast(translate('instruments.deleteFailed'), 'danger');
      return;
    }
    if (members.length) {
      await this.showBlockingMembers(members);
      return;
    }

    const alert = await this.alertController.create({
      header: translate('common.confirm'),
      message: translate('instruments.deleteGroup'),
      buttons: [
        {
          text: translate('common.cancel'),
          role: 'destructive',
        }, {
          text: translate('common.yes'),
          handler: async () => {
            try {
              await this.db.removeGroup(this.instrument.id);
            } catch {
              Utils.showToast(translate('instruments.deleteFailed'), 'danger');
              return;
            }
            await this.modalController.dismiss({
              updated: true,
            });
          }
        }
      ]
    });

    await alert.present();
  }

  /** Names everyone who keeps the group from being deleted, offers to move them. */
  private async showBlockingMembers(members: GroupMemberRef[]): Promise<void> {
    const names = members
      .map((m: GroupMemberRef) => m.pending
        ? `${m.name} (${translate('instruments.memberPending')})`
        : m.archived
          ? `${m.name} (${translate('instruments.memberArchived')})`
          : m.name)
      .join(', ');
    const others = this.db.groups().filter((g: Group) => g.id !== this.instrument.id);

    const alert = await this.alertController.create({
      header: translate('instruments.cannotDeleteTitle'),
      message: translate('instruments.cannotDeleteMembers', { count: members.length, names }),
      buttons: [
        {
          text: translate('common.cancel'),
          role: 'cancel',
        },
        ...(others.length ? [{
          text: translate('instruments.moveAll'),
          handler: () => {
            this.pickMoveTarget(members, others);
          },
        }] : []),
      ],
    });
    await alert.present();
  }

  private async pickMoveTarget(members: GroupMemberRef[], others: Group[]): Promise<void> {
    const alert = await this.alertController.create({
      header: translate('instruments.moveTarget'),
      inputs: others.map((g: Group, i: number) => ({
        type: 'radio' as const,
        label: g.name,
        value: g.id,
        checked: i === 0,
      })),
      buttons: [
        {
          text: translate('common.cancel'),
          role: 'cancel',
        },
        {
          text: translate('instruments.move'),
          handler: (targetId: number) => {
            const target = others.find((g: Group) => g.id === targetId);
            if (target) {
              this.confirmMove(members, target);
            }
          },
        },
      ],
    });
    await alert.present();
  }

  private async confirmMove(members: GroupMemberRef[], target: Group): Promise<void> {
    const alert = await this.alertController.create({
      header: translate('instruments.moveAll'),
      message: translate('instruments.moveConfirm', { count: members.length, target: target.name }),
      buttons: [
        {
          text: translate('common.cancel'),
          role: 'cancel',
        },
        {
          text: translate('instruments.move'),
          handler: async () => {
            try {
              await this.db.movePeopleToGroup(members.map((m: GroupMemberRef) => m.id), this.instrument.id, target.id);
            } catch {
              Utils.showToast(translate('instruments.moveFailed'), 'danger');
              return;
            }
            Utils.showToast(translate('instruments.moveDone', { count: members.length, target: target.name }));
            // Now nobody is left: ask right away whether to delete the group.
            await this.delete();
          },
        },
      ],
    });
    await alert.present();
  }

  async dismiss(): Promise<void> {
    await this.modalController.dismiss();
  }

}
