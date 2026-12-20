export async function resolve(spec, ctx, next) {
  if (spec === 'https://esm.sh/@supabase/supabase-js@2') {
    return next('@supabase/supabase-js', { ...ctx, parentURL: new URL('../../package.json', import.meta.url).href });
  }
  return next(spec, ctx);
}
