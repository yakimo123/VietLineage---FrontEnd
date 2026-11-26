/**
 * The theme catalogue as BE 72f2062 seeds it (V28__website_themes.sql), in GET /website-themes
 * shape. Contract fixture for intercepted tests: not live backend evidence.
 */
const look = (
  layout: string,
  primaryColor: string,
  backgroundColor: string,
  accentColor: string,
) => ({
  layout,
  font: 'BE_VIETNAM_PRO',
  primaryColor,
  backgroundColor,
  textColor: '#172D24',
  accentColor,
  backgroundImageUrl: null,
});
export const websiteThemes = [
  {
    id: 1,
    code: 'DEFAULT',
    name: 'Mặc định',
    description: 'Mẫu giao diện mặc định',
    configuration: look('DEFAULT', '#174538', '#FFF9EE', '#B58A42'),
  },
  {
    id: 2,
    code: 'HERITAGE',
    name: 'Truyền thống',
    description: 'Mẫu giao diện truyền thống',
    configuration: look('HERITAGE', '#174538', '#FFF9EE', '#B58A42'),
  },
  {
    id: 3,
    code: 'GARDEN',
    name: 'Xanh thanh nhã',
    description: 'Mẫu giao diện xanh thanh nhã',
    configuration: look('GARDEN', '#456D52', '#F1F5E9', '#A98B4B'),
  },
  {
    id: 4,
    code: 'RONG_PHUONG',
    name: 'Rồng phượng',
    description: 'Mẫu giao diện rồng phượng',
    configuration: look('RONG_PHUONG', '#8C231F', '#FFF5DD', '#C5973D'),
  },
  {
    id: 5,
    code: 'RONG_MAY',
    name: 'Rồng mây rực rỡ',
    description: 'Mẫu giao diện rồng mây rực rỡ',
    configuration: look('RONG_MAY', '#B02C26', '#FFF8E8', '#D0A343'),
  },
].map((theme) => ({ ...theme, previewImageUrl: null, active: true, version: 0 }));
