export const eventCategories = [
  'Ngày giỗ',
  'Sum họp',
  'Khuyến học',
  'Cuộc họp',
  'Đám cưới',
  'Sự kiện khác',
] as const;
export type EventCategory = (typeof eventCategories)[number];

export interface EventMaterial {
  id: string;
  name: string;
  type: string;
  size: number;
}

export interface EventPhoto {
  src: string;
  title: string;
  caption?: string;
}

export interface FamilyEvent {
  id: string;
  title: string;
  date: string;
  endDate?: string;
  allDay?: boolean;
  startTime: string;
  endTime: string;
  location: string;
  address: string;
  category: EventCategory;
  description: string;
  attendeeCount: number;
  image?: string;
  photos?: EventPhoto[];
  agenda: { time: string; title: string; description: string }[];
  organizer?: string;
  visibility?: 'members' | 'public' | 'private';
  publication?: 'draft' | 'published';
  invitedMemberIds?: string[];
  materials?: EventMaterial[];
  updatedAt?: string;
}

export type EventStatus = 'upcoming' | 'ongoing' | 'past';

export interface EventFilters {
  month: Date;
  search: string;
  status: EventStatus | 'all';
  category: EventCategory | 'all';
  publication?: 'all' | 'draft' | 'published';
}
