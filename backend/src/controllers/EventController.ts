import { Response } from 'express';
import { EventService } from '../services/EventService';
import { AuthenticatedRequest } from '../types';

export class EventController {
  private eventService: EventService;

  constructor() {
    this.eventService = new EventService();
  }

  /**
   * GET /api/v1/events
   * Get all events with optional filters
   */
  async getAllEvents(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { year, eventType } = req.query;

      const filters = {
        year: year ? parseInt(year as string) : undefined,
        eventType: eventType as any,
      };

      const events = await this.eventService.getAllEvents(filters);

      return res.json({
        success: true,
        data: events,
      });
    } catch (error) {
      console.error('Error fetching events:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch events',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * GET /api/v1/events/:id
   * Get event by ID
   */
  async getEventById(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { id } = req.params;
      const event = await this.eventService.getEventById(parseInt(id));

      if (!event) {
        return res.status(404).json({
          success: false,
          message: 'Event not found',
        });
      }

      return res.json({
        success: true,
        data: event,
      });
    } catch (error) {
      console.error('Error fetching event:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch event',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * POST /api/v1/events
   * Create new event
   */
  async createEvent(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const userId = req.user!.id;
      const eventData = req.body;

      const event = await this.eventService.createEvent(eventData, userId);

      return res.status(201).json({
        success: true,
        data: event,
        message: 'Event created successfully',
      });
    } catch (error) {
      console.error('Error creating event:', error);
      return res.status(400).json({
        success: false,
        message: 'Failed to create event',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * PUT /api/v1/events/:id
   * Update event
   */
  async updateEvent(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { id } = req.params;
      const userId = req.user!.id;
      const eventData = req.body;

      const event = await this.eventService.updateEvent(parseInt(id), eventData, userId);

      return res.json({
        success: true,
        data: event,
        message: 'Event updated successfully',
      });
    } catch (error) {
      console.error('Error updating event:', error);
      const statusCode = error instanceof Error && error.message === 'Event not found' ? 404 : 400;
      return res.status(statusCode).json({
        success: false,
        message: 'Failed to update event',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * DELETE /api/v1/events/:id
   * Delete event
   */
  async deleteEvent(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { id } = req.params;

      await this.eventService.deleteEvent(parseInt(id));

      return res.json({
        success: true,
        message: 'Event deleted successfully',
      });
    } catch (error) {
      console.error('Error deleting event:', error);
      const statusCode = error instanceof Error && error.message === 'Event not found' ? 404 : 500;
      return res.status(statusCode).json({
        success: false,
        message: 'Failed to delete event',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * GET /api/v1/events/statistics/:year
   * Get event statistics for a specific year
   */
  async getStatistics(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { year } = req.params;
      const statistics = await this.eventService.getStatistics(parseInt(year));

      return res.json({
        success: true,
        data: statistics,
      });
    } catch (error) {
      console.error('Error fetching statistics:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch statistics',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * GET /api/v1/events/years
   * Get list of years with events
   */
  async getAvailableYears(_req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const years = await this.eventService.getAvailableYears();

      return res.json({
        success: true,
        data: years,
      });
    } catch (error) {
      console.error('Error fetching available years:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch available years',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
}
