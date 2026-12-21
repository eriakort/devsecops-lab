# Intentionally insecure Terraform for ticket 19.
# Scan with: trivy config --severity HIGH,CRITICAL iac/
# Fix the findings so the check passes.

terraform {
  required_version = ">= 1.0"
}

# Public S3 bucket (bad)
resource "aws_s3_bucket" "shopfast_assets" {
  bucket = "shopfast-assets-lab"
  acl    = "public-read"
}

# Open security group (bad)
resource "aws_security_group" "shopfast_app" {
  name        = "shopfast-app"
  description = "ShopFast application"

  ingress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# Overly permissive IAM (bad)
resource "aws_iam_policy" "shopfast_admin" {
  name = "shopfast-admin"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "*"
      Resource = "*"
    }]
  })
}
