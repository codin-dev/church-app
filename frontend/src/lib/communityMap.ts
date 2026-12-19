export const communityMapPath = '/dashboard/community-map';

export function memberMapHref(id: number) {
  return `${communityMapPath}?memberId=${id}`;
}

export function mapMemberId(value: string | null) {
  if (!value || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= 2147483647 ? id : null;
}
