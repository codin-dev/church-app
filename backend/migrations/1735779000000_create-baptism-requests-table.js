/**
 * Migration: Create baptism_requests table
 *
 * This table stores baptism requests submitted by individuals
 * who wish to be baptized in the church.
 */

exports.up = (pgm) => {
  pgm.createTable('baptism_requests', {
    id: {
      type: 'serial',
      primaryKey: true
    },
    first_name: {
      type: 'varchar(100)',
      notNull: true
    },
    last_name: {
      type: 'varchar(100)',
      notNull: true
    },
    birth_date: {
      type: 'date',
      notNull: true
    },
    birth_place: {
      type: 'varchar(100)',
      notNull: true,
      comment: 'Localitatea nașterii'
    },
    birth_county: {
      type: 'varchar(100)',
      notNull: true,
      comment: 'Județul nașterii'
    },
    residence_city: {
      type: 'varchar(100)',
      notNull: true,
      comment: 'Localitatea domiciliului'
    },
    residence_address: {
      type: 'text',
      notNull: true,
      comment: 'Adresa completă domiciliu'
    },
    phone: {
      type: 'varchar(20)',
      notNull: true
    },
    email: {
      type: 'varchar(255)',
      notNull: false,
      comment: 'Email opțional'
    },
    baptism_date: {
      type: 'date',
      notNull: false,
      comment: 'Data dorită pentru botez (opțional)'
    },
    status: {
      type: 'varchar(20)',
      notNull: true,
      default: 'pending',
      comment: 'pending, approved, rejected, completed'
    },
    notes: {
      type: 'text',
      notNull: false,
      comment: 'Notițe interne pentru conducerea bisericii'
    },
    rejection_reason: {
      type: 'text',
      notNull: false,
      comment: 'Motivul respingerii (dacă este cazul)'
    },
    pdf_path: {
      type: 'varchar(500)',
      notNull: false,
      comment: 'Calea către PDF-ul generat'
    },
    created_by: {
      type: 'integer',
      notNull: false,
      references: 'users',
      onDelete: 'SET NULL',
      comment: 'User ID dacă a fost creat de un utilizator autentificat'
    },
    approved_by: {
      type: 'integer',
      notNull: false,
      references: 'users',
      onDelete: 'SET NULL',
      comment: 'User ID al celui care a aprobat'
    },
    approved_at: {
      type: 'timestamp',
      notNull: false
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('current_timestamp')
    },
    updated_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('current_timestamp')
    }
  });

  // Create indexes for better query performance
  pgm.createIndex('baptism_requests', 'status');
  pgm.createIndex('baptism_requests', 'created_at');
  pgm.createIndex('baptism_requests', ['last_name', 'first_name']);
  pgm.createIndex('baptism_requests', 'baptism_date');

  // Add comment to table
  pgm.sql(`
    COMMENT ON TABLE baptism_requests IS 'Cereri de botez trimise de persoane care doresc să fie botezate';
  `);
};

exports.down = (pgm) => {
  pgm.dropTable('baptism_requests');
};
