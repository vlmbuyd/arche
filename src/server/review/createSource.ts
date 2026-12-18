import type { ReviewOptions } from "../options.ts";
import { FileReviewSource } from "./fileSource.ts";
import { NotionReviewSource } from "./notionSource.ts";
import type { ReviewSource } from "./source.ts";

/** 노션 토큰을 읽는 환경 변수예요. 토큰은 설정 파일이나 저장소에 적지 않아요 */
export const NOTION_TOKEN_ENV = "ARCHE_NOTION_TOKEN";
/** 컨펌한 사람이 사람(people) 속성일 때 나를 가리킬 노션 사용자 ID예요 */
export const NOTION_USER_ENV = "ARCHE_NOTION_USER_ID";

export class SourceUnavailable extends Error {}

/** 설정대로 제안서 소스를 만들어요 */
export const createReviewSource = (
  review: ReviewOptions,
  repoRoot: string,
  env: Record<string, string | undefined> = process.env,
): ReviewSource => {
  if (review.source === "files")
    return new FileReviewSource(review.dir, repoRoot, review.statuses);

  const token = env[NOTION_TOKEN_ENV];
  if (!token)
    throw new SourceUnavailable(
      `노션 제안함을 읽으려면 ${NOTION_TOKEN_ENV} 환경 변수에 노션 통합 토큰을 넣어 주세요`,
    );

  return new NotionReviewSource({
    database: review.database,
    token,
    properties: review.properties,
    statuses: review.statuses,
    userId: env[NOTION_USER_ENV],
  });
};
