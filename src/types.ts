export interface HotelProfile {
  headerMode: 'text' | 'image';
  brandLogoUrl: string;
  brandPrimary: string;
  brandSecondary: string;
  subtitle: string;
  tagline: string;
  publicDomain: string;
  avatarUrl: string;
  hotelAddress: string;
  hotelPhone: string;
  hotelEmail: string;
}

export interface BackgroundSettings {
  mode: 'image' | 'video';
  imageUrl: string;
  videoUrl: string;
  blurAmount: number;
  overlayOpacity: number;
}

export interface LinkSection {
  id: string;
  title: string;
  order: number;
}

export interface LinkSubItem {
  id: string;
  title: string;
  url: string;
}

export interface HotelLinkItem {
  id: string;
  sectionId: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  description: string;
  active: boolean;
  clicks: number;
  lastClickedAt: string | null;
  order: number;
  subLinks?: LinkSubItem[];
}

export type SocialPresetIcon =
  | 'whatsapp'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  | 'email'
  | 'website'
  | 'phone'
  | 'custom';

export interface SocialLogoItem {
  id: string;
  label: string;
  url: string;
  iconUrl: string;
  presetIcon: SocialPresetIcon;
  active: boolean;
  clicks: number;
  order: number;
}

export interface SubscriberItem {
  id: string;
  email: string;
  createdAt: string;
}

export interface RoomVideoItem {
  id: string;
  title: string;
  youtubeUrl: string;
  duration: string;
  description: string;
  active: boolean;
  order: number;
}

export interface RoomViewConfig {
  pageTitle: string;
  playlistTitle: string;
  subtitle: string;
  bookingUrl: string;
  whatsappUrl: string;
  videos: RoomVideoItem[];
}

export interface PublicHubData {
  profile: HotelProfile;
  background: BackgroundSettings;
  sections: LinkSection[];
  links: HotelLinkItem[];
  socialLinks: SocialLogoItem[];
  roomView?: RoomViewConfig;
}

export interface AdminHubState extends PublicHubData {
  roomView: RoomViewConfig;
  pageViews: number;
  subscribers: SubscriberItem[];
}

export type MediaCategory =
  | 'avatar'
  | 'brandLogo'
  | 'bgImage'
  | 'bgVideo'
  | 'linkThumb'
  | 'socialIcon'
  | 'other';

export interface MediaAssetRecord {
  id: string;
  kind: 'image' | 'video';
  category: MediaCategory;
  name: string;
  contentType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string;
  uploadedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

