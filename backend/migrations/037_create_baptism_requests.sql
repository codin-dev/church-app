-- Create baptism_requests table
CREATE TABLE IF NOT EXISTS baptism_requests (
    id SERIAL PRIMARY KEY,
    first_name VARCHAR(255) NOT NULL,
    last_name VARCHAR(255) NOT NULL,
    birth_date DATE NOT NULL,
    birth_place VARCHAR(255) NOT NULL,
    birth_county VARCHAR(255) NOT NULL,
    residence_city VARCHAR(255) NOT NULL,
    residence_address TEXT NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(255),
    baptism_date DATE,
    notes TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    rejection_reason TEXT,
    approved_at TIMESTAMP,
    completed_at TIMESTAMP,
    pdf_path VARCHAR(500),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Create index on status for filtering
CREATE INDEX idx_baptism_requests_status ON baptism_requests(status);

-- Create index on email for lookups
CREATE INDEX idx_baptism_requests_email ON baptism_requests(email);

-- Add update timestamp trigger
CREATE TRIGGER update_baptism_requests_updated_at
    BEFORE UPDATE ON baptism_requests
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
