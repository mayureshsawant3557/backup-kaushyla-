
import { useEffect, useState } from "react";
import agent from "../lib/api/agent"; // Adjust to your Axios instance

export default function usePageAccess(userId, pageCode) {
  const [access, setAccess] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function checkAccess() {
      setLoading(true);
      setError(false);

      try {
        const response = await agent.get(
          "/Base/CheckAccessAsync",
          {
            params: { userId, pageCode }
          }
        );

        if (!cancelled) {
          setAccess(response.data.data);
        }
      } catch {
        if (!cancelled) {
          // Fail closed if the access check fails
          setError(true);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    if (userId && pageCode) {
      checkAccess();
    } else {
      setError(true);
      setLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [userId, pageCode]);

  return { access, loading, error };
}
