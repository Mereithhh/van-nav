import pinyin from 'pinyin-match';

export const getOptions = (rawList: any) => {
  return (rawList || []).map((item: any) => ({
    label: item.name,
    value: item.name,
    key: item.id,
  }));
};

export const getFilter = (rawList: any) => {
  return (rawList || []).map((item: any) => ({
    text: item.name,
    value: item.name,
  }));
};

export const mutiSearch = (s?: string, t?: string) => {
  if (!s || !t) return false;
  const source = String(s).toLowerCase();
  const target = String(t).toLowerCase();
  const rawInclude = source.includes(target);
  const pinYinInclude = Boolean(pinyin.match(source, target));
  return rawInclude || pinYinInclude;
};
