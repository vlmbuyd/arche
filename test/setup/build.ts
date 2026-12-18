import { execFileSync } from "node:child_process";
import { join } from "node:path";

/** 예제 프로젝트는 설치한 사람처럼 배포본을 써요. 그래서 테스트 전에 배포본을 새로 만들어요 */
export default function setup() {
  execFileSync(process.execPath, [join(__dirname, "../../scripts/build.mjs")], {
    stdio: "inherit",
  });
}
