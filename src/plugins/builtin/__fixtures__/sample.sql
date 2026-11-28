--
-- PostgreSQL database dump
--

SET statement_timeout = 0;
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);

CREATE SCHEMA sales;
CREATE TYPE public.order_status AS ENUM ('new', 'paid');

CREATE FUNCTION public.touch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at = now(); -- not a comment end;
  RETURN NEW;
END;
$$;

CREATE TABLE public.users (
    id bigint NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255),
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    tags text[],
    "Order" integer DEFAULT 0
);

CREATE TABLE sales.orders (
    id integer NOT NULL,
    user_id bigint NOT NULL,
    status public.order_status DEFAULT 'new'::public.order_status NOT NULL,
    total numeric(10,2) DEFAULT 0.00,
    paid_at timestamp(3) with time zone,
    payload jsonb,
    CONSTRAINT orders_total_check CHECK ((total >= (0)::numeric))
);

CREATE TABLE public.order_items (
    order_id integer NOT NULL,
    line_no smallint NOT NULL,
    product_code character(8) NOT NULL,
    note text DEFAULT 'a;b'::text
);

CREATE TABLE public.logs_2024 PARTITION OF public.logs FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');

CREATE VIEW public.user_summary AS
 SELECT u.id,
    u.name
   FROM public.users u;

COMMENT ON TABLE public.users IS 'ユーザー';
COMMENT ON COLUMN public.users.name IS '氏名';
COMMENT ON COLUMN sales.orders.total IS 'it''s total';
COMMENT ON VIEW public.user_summary IS 'サマリ';

COPY public.users (id, name, email, created_at, tags, "Order") FROM stdin;
1	Alice	a@example.com	2024-01-01 00:00:00	\N	0
2	CREATE TABLE fake (id int);	b@example.com	2024-01-02 00:00:00	\N	0
\.

INSERT INTO public.order_items VALUES (1, 1, 'ABC', 'x;y');

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

ALTER TABLE ONLY sales.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (order_id, line_no);

ALTER TABLE ONLY sales.orders
    ADD CONSTRAINT orders_user_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT items_order_fk FOREIGN KEY (order_id) REFERENCES sales.orders(id);

CREATE INDEX idx_users_email ON public.users USING btree (email);
