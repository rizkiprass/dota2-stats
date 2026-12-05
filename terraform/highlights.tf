# Video files remain private in S3; CloudFront can read published objects only.
resource "aws_s3_bucket" "highlights" {
  bucket = "${var.dashboard_bucket_name}-highlights"
}

resource "aws_s3_bucket_public_access_block" "highlights" {
  bucket                  = aws_s3_bucket.highlights.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_cors_configuration" "highlights" {
  bucket = aws_s3_bucket.highlights.id
  cors_rule {
    allowed_headers = ["content-type", "if-none-match"]
    allowed_methods = ["PUT"]
    allowed_origins = compact(["https://${aws_cloudfront_distribution.dashboard.domain_name}", var.dashboard_domain == "" ? "" : "https://${var.dashboard_domain}"])
    max_age_seconds = 300
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "highlights" {
  bucket = aws_s3_bucket.highlights.id
  rule {
    id     = "expire-pending-uploads"
    status = "Enabled"
    filter { prefix = "pending/" }
    expiration { days = 2 }
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}

resource "aws_s3_bucket_policy" "highlights" {
  bucket = aws_s3_bucket.highlights.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "CloudFrontReadPublishedVideos"
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.highlights.arn}/videos/*"
      Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.dashboard.arn } }
    }]
  })
}

resource "aws_iam_role_policy" "highlight_api" {
  name = "${var.project_name}-highlight-api"
  role = aws_iam_role.upload_api_exec.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject"], Resource = ["${aws_s3_bucket.highlights.arn}/private/manifest.json", "${aws_s3_bucket.highlights.arn}/pending/*"] },
    { Effect = "Allow", Action = ["s3:ListBucket"], Resource = aws_s3_bucket.highlights.arn }
  ] })
}

resource "aws_ecr_repository" "highlight_worker" {
  name = "${var.project_name}-highlight-worker"
  image_scanning_configuration { scan_on_push = true }
}

variable "highlight_worker_image_uri" {
  description = "Full image URI for the highlight worker. Build and push the image before applying."
  type        = string
  default     = ""
}

resource "aws_iam_role" "highlight_worker" {
  name               = "${var.project_name}-highlight-worker"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }] })
}
resource "aws_iam_role_policy_attachment" "highlight_worker_logs" {
  role       = aws_iam_role.highlight_worker.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}
resource "aws_iam_role_policy" "highlight_worker" {
  name = "${var.project_name}-highlight-worker-s3"
  role = aws_iam_role.highlight_worker.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource = "${aws_s3_bucket.highlights.arn}/*" },
    { Effect = "Allow", Action = ["s3:ListBucket"], Resource = aws_s3_bucket.highlights.arn }
  ] })
}
resource "aws_cloudwatch_log_group" "highlight_worker" {
  name              = "/aws/lambda/${var.project_name}-highlight-worker"
  retention_in_days = 30
}
resource "aws_lambda_function" "highlight_worker" {
  count                          = var.highlight_worker_image_uri == "" ? 0 : 1
  function_name                  = "${var.project_name}-highlight-worker"
  role                           = aws_iam_role.highlight_worker.arn
  package_type                   = "Image"
  image_uri                      = var.highlight_worker_image_uri
  architectures                  = ["x86_64"]
  memory_size                    = 512
  timeout                        = 180
  reserved_concurrent_executions = 1
  environment { variables = { HIGHLIGHT_BUCKET = aws_s3_bucket.highlights.bucket } }
  depends_on = [aws_cloudwatch_log_group.highlight_worker, aws_iam_role_policy.highlight_worker, aws_iam_role_policy_attachment.highlight_worker_logs]
}
resource "aws_lambda_permission" "highlight_s3" {
  count         = var.highlight_worker_image_uri == "" ? 0 : 1
  statement_id  = "AllowS3Highlights"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.highlight_worker[0].function_name
  principal     = "s3.amazonaws.com"
  source_arn    = aws_s3_bucket.highlights.arn
}
resource "aws_s3_bucket_notification" "highlights" {
  count  = var.highlight_worker_image_uri == "" ? 0 : 1
  bucket = aws_s3_bucket.highlights.id
  lambda_function {
    lambda_function_arn = aws_lambda_function.highlight_worker[0].arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "pending/"
    filter_suffix       = ".mp4"
  }
  depends_on = [aws_lambda_permission.highlight_s3]
}
resource "aws_cloudwatch_event_rule" "highlight_cleanup" {
  count               = var.highlight_worker_image_uri == "" ? 0 : 1
  name                = "${var.project_name}-highlight-cleanup"
  schedule_expression = "rate(1 hour)"
}
resource "aws_cloudwatch_event_target" "highlight_cleanup" {
  count = var.highlight_worker_image_uri == "" ? 0 : 1
  rule  = aws_cloudwatch_event_rule.highlight_cleanup[0].name
  arn   = aws_lambda_function.highlight_worker[0].arn
  input = jsonencode({ action = "cleanup" })
}
resource "aws_lambda_permission" "highlight_cleanup" {
  count         = var.highlight_worker_image_uri == "" ? 0 : 1
  statement_id  = "AllowHighlightCleanup"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.highlight_worker[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.highlight_cleanup[0].arn
}
output "highlight_worker_repository_url" { value = aws_ecr_repository.highlight_worker.repository_url }
