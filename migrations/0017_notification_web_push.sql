-- Phase 2: revocable browser Web Push subscriptions and durable delivery attempts.
CREATE TABLE notification_push_subscriptions (
 id serial PRIMARY KEY,
 user_id varchar(100) NOT NULL,
 endpoint text NOT NULL UNIQUE,
 p256dh text NOT NULL,
 auth text NOT NULL,
 user_agent text,
 created_at timestamp NOT NULL DEFAULT now(),
 updated_at timestamp NOT NULL DEFAULT now(),
 last_success_at timestamp,
 disabled_at timestamp
);
CREATE INDEX notification_push_subscriptions_user_idx ON notification_push_subscriptions(user_id);

CREATE TABLE notification_push_deliveries (
 id serial PRIMARY KEY,
 notification_id integer NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
 subscription_id integer NOT NULL REFERENCES notification_push_subscriptions(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'pending',
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamp NOT NULL DEFAULT now(),
 last_error text,
 created_at timestamp NOT NULL DEFAULT now(),
 delivered_at timestamp
);
CREATE UNIQUE INDEX notification_push_deliveries_event_device_uidx ON notification_push_deliveries(notification_id,subscription_id);
CREATE INDEX notification_push_deliveries_pending_idx ON notification_push_deliveries(status,next_attempt_at);
