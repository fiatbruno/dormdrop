import { useEffect, useLayoutEffect, useRef } from "react";
import { Client } from "@stomp/stompjs";
import { profilePictureUpdatesTopic, websocketUrl } from "../api/messagingApi";
import { tokenExpiresAt } from "../auth/session";
import useAuth from "./useAuth";

export default function useMarketplaceUpdates(onUpdate, { listings = false, profilePictures = false }) {
  const { token } = useAuth();
  const callback = useRef(onUpdate);
  useLayoutEffect(() => { callback.current = onUpdate; }, [onUpdate]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    const client = new Client({
      brokerURL: websocketUrl(),
      reconnectDelay: 4000,
      connectionTimeout: 10000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      beforeConnect: () => {
        if (tokenExpiresAt(token) <= Date.now()) {
          void client.deactivate();
          return;
        }
        client.connectHeaders = { Authorization: `Bearer ${token}` };
      },
      onConnect: () => {
        if (!active) return;
        if (listings) {
          client.subscribe("/topic/listings", () => {
            if (active) callback.current();
          });
        }
        if (profilePictures) {
          client.subscribe(profilePictureUpdatesTopic, (frame) => {
            if (active) callback.current(frame.body);
          });
        }
        callback.current();
      },
    });
    client.activate();
    // Keep listing pages usable when the connection is temporarily unavailable.
    const timer = listings ? window.setInterval(() => callback.current(), 15000) : null;
    return () => {
      active = false;
      window.clearInterval(timer);
      void client.deactivate();
    };
  }, [token, listings, profilePictures]);
}
