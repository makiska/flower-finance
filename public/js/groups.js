export const PLANT_GROUPS = [
  'Ароидные',
  'Хойи',
  'Бегонии',
  'Папоротники',
  'Фикусы',
  'Марантовые',
  'Суккуленты и кактусы',
  'Цветущие',
  'Другие растения',
];

export const FIXED_GROUPS = [...PLANT_GROUPS, 'Расходники'];

export function itemBadge(item) {
  return item.group || item.category_name || '';
}
