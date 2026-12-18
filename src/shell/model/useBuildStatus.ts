import {
  BUILD_EVENTS_PATH,
  INITIAL_BUILD,
  type BuildStatus,
} from "../../protocol/build.ts";
import { useEffect, useState } from "react";

/** 개발 서버의 빌드 상태를 구독해요. 시안 코드가 깨지면 오류를 보여 주려고 써요 */
export default function useBuildStatus() {
  const [status, setStatus] = useState<BuildStatus>(INITIAL_BUILD);

  useEffect(() => {
    const source = new EventSource(BUILD_EVENTS_PATH);
    source.onmessage = (message: MessageEvent<string>) =>
      setStatus(JSON.parse(message.data) as BuildStatus);

    return () => source.close();
  }, []);

  return status;
}
