-- New plan prices, 30 November 2026
--
--            Monthly    Yearly (paid once)        Works out to
--   Premium  Rs 499     Rs 3,588 (= 299 x 12)     Rs 299 a month
--   Pro      Rs 899     Rs 7,788 (= 649 x 12)     Rs 649 a month
--
-- price_yearly is the full amount charged for a year. Checkout reads these columns, so the
-- Pricing page and the amount charged always match. Existing subscriptions keep what they paid.

update public.subscription_plans set price_monthly = 499, price_yearly = 3588 where id = 'premium';
update public.subscription_plans set price_monthly = 899, price_yearly = 7788 where id = 'pro';

-- RESTORE (previous prices)
-- update public.subscription_plans set price_monthly = 299, price_yearly = 2999 where id = 'premium';
-- update public.subscription_plans set price_monthly = 599, price_yearly = 5999 where id = 'pro';
