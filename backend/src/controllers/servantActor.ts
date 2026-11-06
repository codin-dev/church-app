import { isAdmin } from '../access/checks';
import { AuthenticatedRequest } from '../types';
import { ServantActor } from '../services/ServantLeadership';

/** Who is making the request, for the servant services */
export function actorOf(req: AuthenticatedRequest): ServantActor {
  return { id: req.user!.id, roles: req.user!.roles, isAdmin: isAdmin(req.user!) };
}
