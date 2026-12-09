import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { Locale } from 'emojibase';

import type { CustomEmojiCatalog } from '@/mastodon/features/emoji/catalog';
import { toSupportedLocale } from '@/mastodon/features/emoji/locale';
import { createAsyncThunk } from '@/mastodon/store/typed_functions';

interface EmojisState extends CustomEmojiCatalog {
  customLoaded: boolean;
  localesLoaded: Locale[];
}

const initialState: EmojisState = {
  custom: {},
  customCategories: {},
  customLoaded: false,
  localesLoaded: [],
};

function replaceCatalog(state: EmojisState, catalog: CustomEmojiCatalog) {
  state.custom = catalog.custom;
  state.customCategories = catalog.customCategories;
  state.customLoaded = true;
}

const emojisSlice = createSlice({
  name: 'emojis',
  initialState,
  reducers: {
    replaceCustomEmojiCatalog(
      state,
      action: PayloadAction<CustomEmojiCatalog>,
    ) {
      replaceCatalog(state, action.payload);
    },
    loadLocale(state, action: PayloadAction<string>) {
      const locale = toSupportedLocale(action.payload);
      if (!state.localesLoaded.includes(locale)) {
        state.localesLoaded.push(locale);
      }
    },
  },
  extraReducers(builder) {
    builder.addAsyncThunk(loadCustomEmojis, {
      fulfilled(state, action) {
        // A fresh worker snapshot can arrive before startup hydration finishes.
        if (!state.customLoaded && action.payload)
          replaceCatalog(state, action.payload);
      },
    });
  },
});

export const emojis = emojisSlice.reducer;
export const { loadLocale, replaceCustomEmojiCatalog } = emojisSlice.actions;

export const loadCustomEmojis = createAsyncThunk(
  `${emojisSlice.name}/loadCustomEmojis`,
  async () => {
    const { loadAllCustomEmoji } =
      await import('@/mastodon/features/emoji/database');
    const emojis = await loadAllCustomEmoji();
    if (!emojis) return null;

    const { buildCustomEmojiCatalog } =
      await import('@/mastodon/features/emoji/catalog');
    return buildCustomEmojiCatalog(emojis);
  },
);
