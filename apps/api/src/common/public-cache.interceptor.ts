import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';

/**
 * Lectures publiques servies par le cache du CDN quelques secondes : cent visiteurs sur la même page ne réveillent
 * alors la fonction qu'une fois (c'est le temps de calcul qui est compté par l'hébergeur).
 * [chemin, durée de fraîcheur, durée pendant laquelle l'ancienne réponse reste servie le temps d'en préparer une neuve]
 */
const RULES: [RegExp, number, number][] = [
  [/^\/tournaments\/[^/]+\/state$/, 5, 5], // score en direct
  [/^\/tournaments\/[^/]+\/predictions$/, 10, 20],
  [/^\/tournaments$/, 30, 120],
  [/^\/tournaments\/recent-results$/, 60, 300],
  [/^\/events(\/[^/]+(\/(standings|schedule))?)?$/, 15, 30],
  [/^\/tournaments\/(leaderboard|predictors\/leaderboard|players\/(profile|head-to-head))$/, 60, 300],
  [/^\/(settings|news|gallery|gallery\/albums|products|games|clubs|public\/clubs(\/[^/]+)?|loyalty\/settings|payments\/config)$/, 30, 120],
];

/** Consigne de cache d'une requête, ou null si elle doit toujours être recalculée. Une requête accompagnée d'un jeton
 *  (membre connecté qui doit voir ses brouillons ou ses dernières modifications) n'est jamais mise en cache. */
export function publicCacheFor(method: string, path: string, authorization: string | undefined): string | null {
  if (method !== 'GET' || authorization) return null;
  const clean = path.replace(/^\/api(?=\/)/, '').replace(/\/$/, '');
  const rule = RULES.find(([re]) => re.test(clean));
  return rule ? `max-age=${rule[1]}, stale-while-revalidate=${rule[2]}` : null;
}

@Injectable()
export class PublicCacheInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const cache = publicCacheFor(req.method, req.path, req.headers.authorization);
    if (!cache) return next.handle();
    // Seulement après un succès : une erreur (tournoi introuvable, panne) n'est jamais mémorisée.
    return next.handle().pipe(
      tap(() => {
        // Réservé au CDN : le navigateur, lui, continue de ne rien garder (voir noStore).
        res.setHeader('Vercel-CDN-Cache-Control', cache);
        // La réponse est partagée entre tous les appelants : l'autorisation CORS ne doit pas nommer l'un d'eux.
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.removeHeader('Access-Control-Allow-Credentials');
        res.removeHeader('Vary');
      }),
    );
  }
}
