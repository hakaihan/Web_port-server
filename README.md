# Web_port-server
웹 포트폴리오(서버 관리) — Cloudflare Pages + Functions + KV

## 구성
```
index.html                    화면 전체 (디자인 · 관리자 모드)
functions/api/[[path]].js     로그인 · 데이터 저장 서버 (Cloudflare Pages Functions)
```

- 포트폴리오 내용(글, 사진, 프로젝트, 영상 주소, 관리자 계정)은 이 저장소가 아니라 **Cloudflare KV(`PORTFOLIO`)** 에 저장됩니다.
  - 내용 수정은 사이트의 **관리자 모드**에서 하면 바로 저장됩니다.
  - `index.html` 안의 기본 데이터는 서버에 데이터가 없을 때만 쓰입니다.
- 디자인 · 기능 수정은 이 저장소의 파일을 고치면 Cloudflare Pages가 자동으로 다시 배포합니다.

## Cloudflare Pages 설정
| 항목 | 값 |
|---|---|
| 프레임워크 | 없음 |
| 빌드 명령 | (비움) |
| 빌드 출력 디렉터리 | `/` |
| KV 바인딩 | 변수 이름 `PORTFOLIO` → KV 네임스페이스 `PORTFOLIO` |

## API
| 요청 | 설명 |
|---|---|
| `GET /api/data` | 포트폴리오 데이터 (로그인 시 계정 정보 포함) |
| `PUT /api/data` | 데이터 저장 (로그인 필요) |
| `POST /api/login` | `{ id, pw }` → 로그인 토큰 (7일 유효) |
| `POST /api/logout` | 로그아웃 |

비밀번호는 `SHA-256(salt + ':' + 비밀번호)` 로만 저장됩니다.
