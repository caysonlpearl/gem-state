-- Keep the native listing editor aligned with the public marketplace taxonomy.
CREATE OR REPLACE FUNCTION public.mobile_listing_scope_allowed(_category text,_title text,_description text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(_category=ANY(ARRAY[
 'cars-trucks','motorcycles','rvs-campers','boats','powersports','auto-parts','trailers',
 'furniture','apparel-accessories','baby-kids','books-media','collectibles','crafts-hobbies',
 'electronics','health-beauty','home-garden','jewelry-watches','musical-instruments','office-business',
 'tickets-events','tools-equipment','industrial','outdoor-sporting','farm-garden','general',
 'other-real-estate','services','jobs','pets']) AND
 (coalesce(_title,'')||' '||coalesce(_description,'')) !~*
 $pattern$(^|[^a-zA-Z0-9_])(firearms?|ammunition|ammo|rifles?|pistols?|revolvers?|shotguns?|glock|ar[ -]?15|ak[ -]?47|bump[ -]?stocks?|automatic[ -]?conversion|explosives?|silencers?)($|[^a-zA-Z0-9_])$pattern$,false)
$$;
