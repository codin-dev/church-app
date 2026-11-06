import { Request, Response } from 'express';
import { AccessUserService } from '../services/AccessUserService';
import { AccessRoleService } from '../services/AccessRoleService';
import { AuthenticatedRequest } from '../types';
import { actorOf } from './servantActor';

const actor = (req: Request) => (req as AuthenticatedRequest).user!.id;
const idOf = (req: Request, name = 'id') => Number(req.params[name]);

/** Admin-only endpoints for people, roles and permissions. Errors flow to the global handler. */
export class AccessController {
  private users = new AccessUserService();
  private roles = new AccessRoleService();

  private async sendDetail(res: Response, userId: number) {
    res.json({ success: true, data: await this.users.getDetail(userId) });
  }

  listUsers = async (_req: Request, res: Response) => {
    res.json({ success: true, data: await this.users.list() });
  };

  getUser = async (req: Request, res: Response) => this.sendDetail(res, idOf(req));

  assignRole = async (req: Request, res: Response) => {
    await this.users.assignRole(actor(req), idOf(req), idOf(req, 'roleId'));
    await this.sendDetail(res, idOf(req));
  };

  revokeRole = async (req: Request, res: Response) => {
    await this.users.revokeRole(actor(req), idOf(req), idOf(req, 'roleId'));
    await this.sendDetail(res, idOf(req));
  };

  deactivate = async (req: Request, res: Response) => {
    await this.users.deactivate(actor(req), idOf(req));
    await this.sendDetail(res, idOf(req));
  };

  reactivate = async (req: Request, res: Response) => {
    await this.users.reactivate(actor(req), idOf(req));
    await this.sendDetail(res, idOf(req));
  };

  revokeSessions = async (req: Request, res: Response) => {
    await this.users.revokeSessions(actor(req), idOf(req));
    await this.sendDetail(res, idOf(req));
  };

  sendPasswordReset = async (req: Request, res: Response) => {
    await this.users.sendPasswordReset(actor(req), idOf(req));
    await this.sendDetail(res, idOf(req));
  };

  linkMember = async (req: Request, res: Response) => {
    await this.users.linkMember(actorOf(req as AuthenticatedRequest), idOf(req), Number(req.body.memberId));
    await this.sendDetail(res, idOf(req));
  };

  changeEmail = async (req: Request, res: Response) => {
    await this.users.changeEmail(actor(req), idOf(req), String(req.body.email));
    await this.sendDetail(res, idOf(req));
  };

  invite = async (req: Request, res: Response) => {
    const { email, memberId, displayName, roleIds } = req.body;
    const result = await this.users.invite(actor(req), {
      email, memberId: memberId ? Number(memberId) : undefined, displayName, roleIds: (roleIds ?? []).map(Number),
    });
    res.status(201).json({ success: true, data: result });
  };

  membersWithoutAccount = async (req: Request, res: Response) => {
    res.json({ success: true, data: await this.users.membersWithoutAccount(String(req.query.search ?? '')) });
  };

  listRoles = async (_req: Request, res: Response) => {
    res.json({ success: true, data: await this.roles.list() });
  };

  getRole = async (req: Request, res: Response) => {
    res.json({ success: true, data: await this.roles.get(idOf(req)) });
  };

  createRole = async (req: Request, res: Response) => {
    const { displayName, description, permissions } = req.body;
    const role = await this.roles.create(actor(req), { displayName, description: description ?? null, permissions });
    res.status(201).json({ success: true, data: role });
  };

  updateRole = async (req: Request, res: Response) => {
    const { displayName, description, permissions } = req.body;
    res.json({ success: true, data: await this.roles.update(actor(req), idOf(req), { displayName, description, permissions }) });
  };

  duplicateRole = async (req: Request, res: Response) => {
    res.status(201).json({ success: true, data: await this.roles.duplicate(actor(req), idOf(req)) });
  };

  deleteRole = async (req: Request, res: Response) => {
    await this.roles.remove(actor(req), idOf(req));
    res.json({ success: true });
  };

  zones = async (_req: Request, res: Response) => {
    res.json({ success: true, data: await this.roles.zones() });
  };

  whoCan = async (req: Request, res: Response) => {
    res.json({ success: true, data: await this.roles.whoCan(String(req.query.permission)) });
  };
}
