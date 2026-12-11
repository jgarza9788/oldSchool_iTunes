/** What differs between the iTunes versions. Components read these flags; colours and textures live in styles/. */
import { computed } from '@preact/signals';
import type { LibraryView, SkinId } from '../core';
import { skinId } from './state';

export interface Skin {
  id: SkinId;
  name: string;
  year: string;
  blurb: string;
  /** A source list down the left, or tabs across the top. */
  nav: 'sidebar' | 'tabs';
  /** A title bar of its own above the toolbar. */
  titlebar: boolean;
  /** Window buttons stacked vertically (iTunes 10). */
  vertical: boolean;
  /** Ways to show the Music library; the switcher is hidden when there is only one. */
  views: readonly LibraryView[];
  /** The Artist / Album column browser. */
  browser: boolean;
  /** Albums open in place under their row instead of on a page of their own. */
  expand: boolean;
}

export const SKINS: Record<SkinId, Skin> = {
  '4': { id: '4', name: 'iTunes 4', year: '2003', blurb: 'Brushed metal, Aqua buttons, source list and column browser.', nav: 'sidebar', titlebar: true, vertical: false, views: ['list'], browser: true, expand: false },
  '7': { id: '7', name: 'iTunes 7', year: '2006', blurb: 'Smooth grey, grouped sidebar, album grid and Cover Flow.', nav: 'sidebar', titlebar: true, vertical: false, views: ['list', 'grid', 'coverflow'], browser: false, expand: false },
  '10': { id: '10', name: 'iTunes 10', year: '2010', blurb: 'Upright window buttons and a monochrome sidebar.', nav: 'sidebar', titlebar: false, vertical: true, views: ['list', 'grid', 'coverflow'], browser: false, expand: false },
  '11': { id: '11', name: 'iTunes 11', year: '2012', blurb: 'Flat and borderless: tabs up top, albums that open in place.', nav: 'tabs', titlebar: false, vertical: false, views: ['list'], browser: false, expand: true },
};

export const skin = computed(() => SKINS[skinId.value]);
