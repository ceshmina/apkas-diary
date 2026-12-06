terraform {
  # S3 backend のネイティブロック（use_lockfile）を使うため 1.10 以降を要求する。
  # 従来必要だったロック用の DynamoDB テーブルは作らない。
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source = "hashicorp/aws"
      # 6.75 は Lambda の nodejs26.x を受け付けることを確かめた版。
      # それより前の版は runtime の検証で nodejs26.x を拒む。
      version = "~> 6.75"
    }
  }

  # 実値は backend.hcl に置き、コミットしない。
  #   terraform init -backend-config=backend.hcl
  backend "s3" {}
}
