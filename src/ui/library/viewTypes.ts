export type LibrarySubView = 'bookstore' | 'library' | 'reader';

export interface LibraryNavigationTarget {
  editionId: string;
  sectionId?: string;
  blockId?: string;
}
