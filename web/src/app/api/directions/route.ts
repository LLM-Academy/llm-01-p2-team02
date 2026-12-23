/** POST /api/directions  { pts: [{lat, lng}, …], mode: 'walk' | 'car' }
 *  pts 2~7곳: 처음이 출발, 마지막이 도착, 사이가 경유지(TMAP 은 경유지 5곳까지).
 *  walk: TMAP 보행자 경로 안내(인도·횡단보도를 따라감), car: TMAP 자동차 경로 안내. 키: TMAP_APP_KEY (서버에서만 쓴다)
 *  돌려주는 것: { path: [{lat,lng}…] 지도에 그릴 길, legs: [{m, s}…] 구간별 거리(m)·시간(초), m, s 합계 }
 *  위치는 저장하지 않고 TMAP 에 길을 물을 때만 쓴다. TMAP 약관상 결과는 24시간 넘게 보관하지 않는다(캐시 10분). */
const TMAP_KEY = process.env.TMAP_APP_KEY;
const TMAP_URL = {
  walk: 'https://apis.openapi.sk.com/tmap/routes/pedestrian?version=1',
  car: 'https://apis.openapi.sk.com/tmap/routes?version=1',
} as const;
/** 경유지·도착 점의 pointType. 보행자: PP1~5 / EP, 자동차: B1~5 / E */
const STOP = { walk: /^(PP\d|EP)$/, car: /^(B\d|E)$/ } as const;
const END = { walk: 'EP', car: 'E' } as const;

type Mode = keyof typeof TMAP_URL;
type Pt = { lat: number; lng: number };
type Leg = { m: number; s: number };

const isPt = (p: unknown): p is Pt => {
  const q = p as Pt;
  return !!q && Number.isFinite(q.lat) && Number.isFinite(q.lng) && q.lat > 33 && q.lat < 39 && q.lng > 124 && q.lng < 132; // 한국 안만
};

/** 같은 자리(약 1m 안). 같은 건물의 가게는 좌표가 똑같다 */
const same = (a: Pt, b: Pt) => Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;

interface TFeature {
  geometry: { type: string; coordinates: number[] | number[][] };
  properties: { pointType?: string; distance?: number; time?: number; totalDistance?: number; totalTime?: number };
}

export async function POST(request: Request) {
  let body: { pts?: unknown; mode?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'bad json' }, { status: 400 });
  }
  const pts = body.pts;
  const mode: Mode = body.mode === 'car' ? 'car' : 'walk';
  if (!Array.isArray(pts) || pts.length < 2 || pts.length > 7 || !pts.every(isPt)) {
    return Response.json({ error: 'pts: 한국 안 좌표 2~7곳' }, { status: 400 });
  }
  if (!TMAP_KEY) return Response.json({ error: 'no tmap key' }, { status: 503 });

  // 같은 자리가 이어지면 TMAP 이 400 으로 거절한다. 하나로 묶어서 묻고, 그 구간은 0m·0초로 돌려준다
  const ask = pts.filter((p, i) => !i || !same(p, pts[i - 1]));
  if (ask.length < 2) return Response.json({ path: pts, legs: pts.slice(1).map(() => ({ m: 0, s: 0 })), m: 0, s: 0 });
  const a = ask[0], b = ask[ask.length - 1];
  const r = await fetch(TMAP_URL[mode], {
    method: 'POST',
    headers: { appKey: TMAP_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      startX: a.lng, startY: a.lat, endX: b.lng, endY: b.lat, startName: '출발', endName: '도착',
      ...(ask.length > 2 ? { passList: ask.slice(1, -1).map((p) => `${p.lng},${p.lat}`).join('_') } : {}),
      reqCoordType: 'WGS84GEO', resCoordType: 'WGS84GEO',
      ...(mode === 'car' ? { searchOption: '0' } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!r?.ok) return Response.json({ error: 'tmap', status: r?.status ?? null }, { status: 502 });
  const f = ((await r.json()) as { features?: TFeature[] }).features ?? [];
  if (!f.length) return Response.json({ error: 'no route' }, { status: 422 });

  const path: Pt[] = [];
  const legs: Leg[] = [];
  let cur: Leg = { m: 0, s: 0 };
  for (const x of f) {
    if (x.geometry.type === 'LineString') {
      for (const c of x.geometry.coordinates as number[][]) {
        const q = { lng: c[0], lat: c[1] }, last = path[path.length - 1];
        if (!last || last.lat !== q.lat || last.lng !== q.lng) path.push(q);
      }
      cur.m += x.properties.distance ?? 0;
      cur.s += x.properties.time ?? 0;
    } else if (STOP[mode].test(x.properties.pointType ?? '')) {
      legs.push(cur); // 경유지·도착에서 구간을 끊는다
      cur = { m: 0, s: 0 };
      if (x.properties.pointType === END[mode]) break; // 자동차 응답은 도착 뒤에 점이 더 붙어 올 때가 있다
    }
  }
  const head = f[0].properties;
  let k = 0;
  const all = pts.slice(1).map((p, i) => (same(p, pts[i]) ? { m: 0, s: 0 } : legs[k++]));
  return Response.json(
    // 구간 수가 안 맞으면(응답 모양이 다르면) 구간 값은 버리고 합계만 쓴다
    { path, legs: legs.length === ask.length - 1 ? all : [], m: head.totalDistance ?? 0, s: head.totalTime ?? 0 },
    { headers: { 'Cache-Control': 'private, max-age=600' } },
  );
}
