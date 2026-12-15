import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CONFIG } from '../config/supabase.config';

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  readonly client: SupabaseClient;

  constructor() {
    const retryFetch: typeof fetch = async (input, init) => {
      try {
        return await fetch(input, init);
      } catch (err) {
        // Retry once after 400ms for transient network/sleep socket resets (e.g. ERR_NETWORK_CHANGED)
        await new Promise((resolve) => setTimeout(resolve, 400));
        return fetch(input, init);
      }
    };

    this.client = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
      global: {
        fetch: retryFetch,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
}
