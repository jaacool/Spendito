// File: src/composition/handoverKey.ts
/**
 * PUBLIC key of the Übergabe: it can only encrypt, so it may be public.
 * The private key to open a backup exists only on the developer's computer.
 */
export const HANDOVER_PUBLIC_KEY: JsonWebKey = {
  kty: 'RSA',
  e: 'AQAB',
  n: '406yoDirWiSZCZwK_Pb1J03YzoJpvSOjWFhxzkQg_VNOM25zY6uZ1twEwg9PgQ2tUMfGFX5U9D0VJbZhB7xlSvZbWl5V2IjLgybQ5JAugrnAYS7EXeR279D4K4nl8jXp77WuQEden_mbwOSgqNW8EtIqWdKtQBZYnBkRlBI5thmWHJCxyEsb3wWxRUTKW9CkY0pif8gjuKcmAq__MkwGNFnBVDi5czXoNh0HAr_1-TBKXf8_nRV_TueyItcdYBtJQktgJK2lOL9EIbIzQ9ot-acGWfaxiasMe_k329lfjv0qi1lKx2w4aH6YekxF1JuABcGcX1TiI4-RxVTk8-8Rp5qgk7Ce4nqQDHHt-2qIDKJ-_rO7sSP3GKHQJhP3G0aez3mnl73URRDSnRBAH-NoWMiiFM6erFASyWF1CYdrX6bSq_18ifEH3D3asVNls7xm1-Zk-hvvG-qIQe7kiU5ih-QS4Z9mJuWzc0-IZ1iBh6RXLoZ_XuolDZUEH9PL7lQL',
};
