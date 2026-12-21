# Fixed version of iac/main.tf for ticket 19.
# Private bucket, restricted security group, least-privilege IAM, encryption enabled.

terraform {
  required_version = ">= 1.0"
}

resource "aws_s3_bucket" "shopfast_assets" {
  bucket = "shopfast-assets-lab"
}

resource "aws_s3_bucket_public_access_block" "shopfast_assets" {
  bucket = aws_s3_bucket.shopfast_assets.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "shopfast_assets" {
  bucket = aws_s3_bucket.shopfast_assets.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_security_group" "shopfast_app" {
  name        = "shopfast-app"
  description = "ShopFast application - restricted"

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["10.0.0.0/8"] # example internal range
  }

  egress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_iam_policy" "shopfast_app" {
  name = "shopfast-app"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "s3:GetObject",
        "s3:PutObject"
      ]
      Resource = "arn:aws:s3:::shopfast-assets-lab/*"
    }]
  })
}
