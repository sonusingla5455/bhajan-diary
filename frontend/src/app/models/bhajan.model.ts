export interface Bhajan {
  id: string;
  title: string;
  titleEnglish: string;
  category: string;
  categoryEnglish: string;
  categoryIds: string;
  singer: string;
  singerEnglish: string;
  singerId: string;
  scale: string;
  scaleKey: string;
  scaleIdentity: string;
  surId: string;
  scaleType: string;
  bpm: string | number;
  sthayi: string;
  favorite: boolean;
  reference1Id: string;
  reference2Id: string;
  reference3Id: string;
  reference4Id: string;
  reference5Id: string;
  youtube: string;
  tarz: string;
  raag: string;
  taal: string;
  [key: string]: unknown; // dynamic antara1, antara2, ...
}

export interface CategoryMaster {
  ID?: string | number;
  'Category Hindi'?: string;
  'Category English'?: string;
  'Sorting Order'?: string | number;
}

export interface SingerMaster {
  ID?: string | number;
  'Singer Hindi'?: string;
  'Singer English'?: string;
  'Sorting Order'?: string | number;
}

export interface SurMaster {
  ID?: string | number;
  'Sur / सुर'?: string;
  'पहचान'?: string;
  'Sorting Order'?: string | number;
}

export interface MasterLists {
  categories: CategoryMaster[];
  singers: SingerMaster[];
  surs: SurMaster[];
}

export type SyncState = 'ready' | 'syncing' | 'ok' | 'err';
