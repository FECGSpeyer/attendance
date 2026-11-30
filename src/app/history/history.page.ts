import { Component, OnInit } from '@angular/core';
import { songTitle } from '../utilities/song-sort';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { AlertController, IonItemSliding, IonModal, ModalController } from '@ionic/angular/lazy';
import { format, parseISO } from 'date-fns';
import dayjs from 'dayjs';
import { DbService } from '../services/db.service';
import { Attendance, FieldSelection, History, Person, Song } from '../utilities/interfaces';
import { Utils } from '../utilities/Utils';
import { allPlans } from '../utilities/plan-days';
import { translate } from '@jsverse/transloco';

interface GroupedHistory { date: string; parts: History[] };

@Component({
    selector: 'app-history',
    templateUrl: './history.page.html',
    styleUrls: ['./history.page.scss'],
    standalone: false
})

export class HistoryPage implements OnInit {
  date: string = new Date().toISOString();
  public dateString: string = format(new Date(), 'dd.MM.yyyy');
  conductors: Person[] = [];
  activeConductors: Person[] = [];
  history: History[] = [];
  groupedHistory: GroupedHistory[] = [];
  historyFiltered: History[] = [];
  historyEntry: History = {
    songId: 1,
    person_id: 0,
    date: new Date().toISOString(),
  };
  searchTerm = '';
  songs: Song[] = [];
  otherConductor = 9999999999;
  selectedSongs: number[] = [];
  public songSearchTerm = '';
  public filteredSongs: Song[] = [];

  constructor(
    private modalController: ModalController,
    private db: DbService,
    private alertController: AlertController,
  ) { }

  // TrackBy for history lists (ion-item-sliding elements)
  trackByHistoryId = (_index: number, entry: History): number => entry.id!;
  trackByGroupDate = (_index: number, group: GroupedHistory): string => group.date;

  async handleRefresh(event: any): Promise<void> {
    await this.getHistory();
    event.target.complete();
  }

  async ngOnInit(): Promise<void> {
    this.songs = await this.db.getSongs();
    this.filteredSongs = [...this.songs];
    this.selectedSongs = [this.songs[0].id];
    this.conductors = await this.db.getConductors(true);
    this.activeConductors = this.conductors.filter((con: Person) => !con.left);
    this.historyEntry.person_id = this.activeConductors[0].id;

    await this.getHistory();
  }

  async getHistory(): Promise<void> {
    const attendances: Attendance[] = await this.db.getAttendance(true);
    this.history = (await this.db.getHistory()).map((entry: History): History => {
      const conductor: Person | undefined = this.conductors.find((p: Person) => p.id === entry.person_id);
      return {
        ...entry,
        conductorName: conductor ? `${conductor.firstName} ${conductor.lastName}` : entry.otherConductor,
        number: this.songs.find((song: Song) => song.id === entry.songId)?.number,
        name: this.songs.find((song: Song) => song.id === entry.songId)?.name || entry.name,
        count: attendances.filter((att: Attendance) => this.isSongInPlan(att, entry.songId, entry.attendance?.date ?? entry.date)).length
      };
    });

    const grouped: GroupedHistory = this.history.reduce((r: History, a: History) => {
      r[dayjs(a.attendance?.date ?? a.date).format('DD.MM.YYYY')] = r[dayjs(a.attendance?.date ?? a.date).format('DD.MM.YYYY')] || [];
      r[dayjs(a.attendance?.date ?? a.date).format('DD.MM.YYYY')].push(a);
      return r;
    }, Object.create(null));

    const sorted: string[] = Object.keys(grouped).sort((a: string, b: string): number => dayjs(a).toDate().getTime() - dayjs(b).toDate().getTime());

    this.groupedHistory = sorted.map((date: string) => ({
        date,
        parts: grouped[date]
      }));

    this.initializeItems();
  }

  isSongInPlan(att: Attendance, songId: number, date: string): boolean {
    if (att.type !== 'uebung' || !att.plan) {
      return false;
    }

    if (dayjs(att.date).isBefore(date) && dayjs(att.date).isAfter(dayjs(date).subtract(4, 'months'))) {
      // Every plan of the Termin counts (e.g. one per day).
      return allPlans(att).some(plan => plan.fields?.some((field: FieldSelection) => field.id === String(songId)));
    }

    return false;
  }

  search(event: any): void {
    if (this.history) {
      this.searchTerm = '';
      this.initializeItems();

      this.searchTerm = event.srcElement.value;

      if (!this.searchTerm) {
        return;
      }

      this.historyFiltered = this.filter();
    }
  }

  onDateChanged(value: string | string[], dateModal: IonModal): void {
    if (parseInt(this.dateString.substring(0, 2), 10) !== dayjs(this.historyEntry.date).date()) {
      dateModal.dismiss();
    }

    const isoString = dayjs(String(value)).startOf('day').utc(true).toISOString();
    this.historyEntry.date = isoString;
    this.dateString = this.formatDate(isoString);
  }

  onManualDateInput(event: any): void {
    const value = event.target.value?.trim();
    if (!value) return;

    const match = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!match) {
      event.target.value = this.formatDate(this.historyEntry.date);
      return;
    }

    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const year = parseInt(match[3], 10);

    if (month < 1 || month > 12 || day < 1 || day > 31) {
      event.target.value = this.formatDate(this.historyEntry.date);
      return;
    }

    const date = new Date(year, month - 1, day);
    const isoString = dayjs(date).startOf('day').utc(true).toISOString();

    this.historyEntry.date = isoString;
    this.dateString = this.formatDate(isoString);
  }

  filter(): History[] {
    if (this.searchTerm === '') {
      return this.history;
    } else {
      return this.history.filter((entry: History) => {
        if (this.searchTerm) {
          if (entry.name.toLowerCase().indexOf(this.searchTerm.toLowerCase()) > -1) {
            return true;
          }
          return false;
        }
      });
    }
  }

  initializeItems(): void {
    this.historyFiltered = this.history;
  }

  formatDate(value: string): string {
    return format(parseISO(value), 'dd.MM.yyyy');
  }

  async dismiss(): Promise<void> {
    await this.modalController.dismiss();
  }

  async onConChange() {
    if (this.historyEntry.person_id === this.otherConductor) {
      const alert = await this.alertController.create({
        header: translate('attList.enterConductor'),
        inputs: [
          {
            type: 'text',
            name: 'conductor',
            placeholder: translate('attList.conductor'),
          }
        ],
        buttons: [translate('common.cancel'), {
          text: translate('common.save'),
          handler: (data: any) => {
            this.historyEntry.otherConductor = data.conductor;
          }
        }]
      });

      await alert.present();
    } else {
      delete this.historyEntry.otherConductor;
    }
  }

  async addHistoryEntry(modal: IonModal): Promise<void> {
    if (!this.selectedSongs.length) {
      Utils.showToast(translate('history.selectAtLeastOne'), 'danger');
      return;
    }

    if (this.historyEntry.person_id === this.otherConductor) {
      delete this.historyEntry.person_id;
    }

    const historyEntries: History[] = [];

    for (const songId of this.selectedSongs) {
      historyEntries.push({
        ...this.historyEntry,
        songId,
        visible: true,
      });
    }

    await this.db.addHistoryEntry(historyEntries);

    await modal.dismiss();

    await this.getHistory();
    this.selectedSongs = [];
    this.historyEntry = {
      songId: this.historyEntry.songId,
      person_id: this.conductors[0].id,
      date: this.historyEntry.date,
    };
    this.dateString = format(new Date(this.historyEntry.date), 'dd.MM.yyyy');
  }

  async remove(id: number, sliding: IonItemSliding) {
    try { await Haptics.impact({ style: ImpactStyle.Medium }); } catch { /* Haptics not available in PWA */ }
    const alert = await this.alertController.create({
      header: translate('history.removeConfirm'),
      buttons: [
        {
          text: translate('common.cancel'),
          handler: () => {
            sliding.close();
          },
        }, {
          text: translate('common.yes'),
          handler: async () => {
            try {
              await this.db.removeHistoryEntry(id);
              await this.getHistory();
            } catch (error) {
              Utils.showToast(error, 'danger');
            }
          }
        }
      ]
    });

    await alert.present();
  }

  onSongSearch(event: any) {
    const searchTerm = event.detail.value?.toLowerCase() || '';
    this.songSearchTerm = searchTerm;

    if (!searchTerm.trim()) {
      this.filteredSongs = [...this.songs];
      return;
    }

    this.filteredSongs = this.songs.filter(song => {
      const songText = songTitle(song).toLowerCase();
      return songText.includes(searchTerm);
    });
  }

  resetSongSearch() {
    this.songSearchTerm = '';
    this.filteredSongs = [...this.songs];
  }

  toggleSongSelection(songId: number) {
    // Replace the array (don't mutate in place) so Angular sees a new
    // reference and `<ion-checkbox [checked]>` updates reliably on iOS /
    // macOS Safari, which otherwise can ignore prop changes when the host
    // array reference is unchanged.
    if (this.selectedSongs.includes(songId)) {
      this.selectedSongs = this.selectedSongs.filter(id => id !== songId);
    } else {
      this.selectedSongs = [...this.selectedSongs, songId];
    }
  }
}
