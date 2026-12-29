-- La Ligue a son propre format dans le moteur : les ligues déjà créées (un Survival en championnat) sont reclassées.
UPDATE "Tournament" SET "engineState" = jsonb_set("engineState", '{format}', '"league"') WHERE "engineState"->>'format' = 'survival' AND "engineState" ? 'leagueRounds';
