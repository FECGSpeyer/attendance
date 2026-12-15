import { Injectable } from '@angular/core';
import { DbService } from 'src/app/services/db.service';

@Injectable({
  providedIn: 'root'
})
export class AiService {

  constructor(
    private db: DbService
  ) { }

  async getGroupSynonyms(group: string) {
    const { data } = await this.db.getSupabase().functions.invoke('synonyms-gpt', {
      body: {
        group,
        // synonyms-gpt checks the role in this tenant (older servers ignore it).
        tenantId: this.db.tenant()?.id,
      },
      method: 'POST',
    });

    return data;
  }
}
