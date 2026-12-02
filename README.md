# 취향세권

보증금과 월세 예산을 정하고, 출퇴근과 생활환경에 맞는 집을 지도와 목록에서 비교하는 웹 앱입니다. 지역 또는 학교·직장으로 탐색을 시작할 수 있고, 첫 화면에서 여섯 가지 취향 기준을 바로 적용할 수 있습니다. 동네 지표 비교에서는 도서관·편의점·영화관을 선택해 행정동 기준점에서 시설까지의 직선거리를 비교할 수 있습니다. 편의점·영화관 조회에는 카카오 지도 설정이 필요합니다. 지도 범례의 ‘동별 분포 보기’에서 지표 구간별 동 수를 비교할 수 있습니다. 매물의 원본 분류와 제목의 방 구조가 명확히 다르면 자동으로 분류를 변경하지 않고 ‘구조 확인 필요’로 표시합니다.

## 실행

Node.js 22.12 이상, npm, Python 3.9 이상을 사용합니다.

```sh
npm ci
npm test
```

테스트는 운영 데이터 없이 실행할 수 있습니다. 앱을 띄우거나 빌드하려면 사용할 데이터 파일을 아래 경로에 마련한 뒤 `npm run dev` 또는 `npm run build`를 실행하세요. 아래 경로는 Git에서 제외됩니다.

| 경로 | 내용 |
| --- | --- |
| `src/snapshot/` | 매물, 환경 지표, 주변 시설, 사진 목록과 경계의 JSON |
| `public/data/` | 지도에 쓰는 행정동과 공원의 GeoJSON |
| `public/photos/` | 로컬 데이터의 사진 목록에서 참조하는 이미지 |
| `public/seongnam-parks-preview.png` | 시작 화면에 쓰는 지도 미리보기 |
| `data/raw/` | 로컬 매물 가져오기에 사용하는 CSV |

매물과 환경 지표의 필드는 [`src/listings.ts`](src/listings.ts)와 [`src/dong-data.ts`](src/dong-data.ts)에서 확인할 수 있습니다. 호환되는 매물 CSV가 있으면 `scripts/import_listings.py`에 파일 경로와 `--snapshot-date`를 전달해 JSON을 생성할 수 있습니다.

## 외부 서비스 설정

- 카카오 지도나 장소 검색을 사용하려면 `apikey.example.txt`를 `apikey.txt`로 복사한 뒤 브라우저용 JavaScript 키를 설정하세요.
- 대중교통 경로 조회를 연결하려면 `.env.local`에 브라우저에서 사용할 수 있는 HTTPS 주소를 `TRANSIT_ROUTING_URL`로 지정하세요. 이 서비스는 `fromLat`, `fromLon`, `toLat`, `toLon`, `time`, `alternatives`를 쿼리로 받습니다.
- AI 상담을 사용하려면 서버에 `OPENROUTER_API_KEY`를 설정하세요.

웹 글꼴의 사용 조건은 [라이선스](public/fonts/OFL.txt)에 있습니다.
